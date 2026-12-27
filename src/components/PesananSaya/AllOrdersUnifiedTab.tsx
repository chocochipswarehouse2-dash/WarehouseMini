import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  Filter,
  LayoutGrid,
  List,
  Loader2,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../types';
import { PageInfoButton } from '../common/PageInfoButton';
import { buildProductLookupMap } from '../../utils/productLookup';
import { isStoreAccountSession } from '../../services/permissions';
import {
  fetchUnifiedOrders,
  matchesUnifiedOrderSearch,
  searchUnifiedOnlineArchive,
  UNIFIED_CHANNEL_META,
  UNIFIED_PHASE_META,
  UnifiedOrderChannel,
  UnifiedOrderPhase,
  UnifiedOrderRecord,
  updateUnifiedOrderResi,
} from '../../services/unifiedOrdersService';

export interface AllOrdersUnifiedTabProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  allowedChannels: UnifiedOrderChannel[];
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onOpenChannelTab: (
    tabId: 'manual_shipment' | 'internal_request' | 'shopee' | 'tiktok' | 'website' | 'woocommerce' | 'iglive',
    opts?: { manualOrderType?: 'manual_shipment' | 'alteration_repair' }
  ) => void;
  isTabActive: boolean;
}

type DateRangePreset = 'ALL' | 'TODAY' | '7D' | '30D' | 'CUSTOM';
type ResiFilterMode = 'ALL' | 'NO_RESI' | 'WITH_RESI';
type SortMode = 'NEWEST' | 'OLDEST' | 'CHANNEL' | 'SEQ_ASC';
type DisplayMode = 'table' | 'card';

const PAGE_SIZE = 50;
const VIEW_MODE_STORAGE_KEY = 'wms_all_orders_view_mode_v1';

const PHASE_FILTERS: Array<{ id: 'ALL' | UnifiedOrderPhase; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'siap_diproses', label: 'Siap Diproses' },
  { id: 'sedang_diproses', label: 'Sedang Diproses' },
  { id: 'menunggu_pickup', label: 'Menunggu Pickup/Drop' },
  { id: 'selesai', label: 'Selesai / Dikirim' },
  { id: 'kendala_batal', label: 'Kendala / Batal' },
];

function formatDateTimeShort(raw?: string): string {
  if (!raw) return '-';
  const normalized = raw.includes(' ') && !raw.includes('T') ? raw.replace(' ', 'T') : raw;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

function getLocalYmd(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function csvEscapeCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export const AllOrdersUnifiedTab: React.FC<AllOrdersUnifiedTabProps> = ({
  session,
  productCatalog,
  allowedChannels,
  onShowToast,
  onOpenChannelTab,
  isTabActive,
}) => {
  const isStoreUser = isStoreAccountSession(session);
  const actorName = session?.name || session?.username || 'Admin';

  const [orders, setOrders] = useState<UnifiedOrderRecord[]>([]);
  const [archiveExtraOrders, setArchiveExtraOrders] = useState<UnifiedOrderRecord[]>([]);
  const [channelErrors, setChannelErrors] = useState<Partial<Record<UnifiedOrderChannel, string>>>({});
  const [loading, setLoading] = useState(false);
  const [searchingArchive, setSearchingArchive] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number>(0);

  // Filters & view state
  const [phaseFilter, setPhaseFilter] = useState<'ALL' | UnifiedOrderPhase>('ALL');
  const [channelFilter, setChannelFilter] = useState<'ALL' | UnifiedOrderChannel>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<DateRangePreset>('ALL');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [resiFilter, setResiFilter] = useState<ResiFilterMode>('ALL');
  const [courierFilter, setCourierFilter] = useState<string>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('NEWEST');
  const [page, setPage] = useState(1);

  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    if (typeof window === 'undefined') return 'table';
    try {
      const saved = sessionStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === 'table' || saved === 'card') return saved;
      return window.innerWidth < 768 ? 'card' : 'table';
    } catch {
      return 'table';
    }
  });

  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const [detailOrder, setDetailOrder] = useState<UnifiedOrderRecord | null>(null);
  const [copiedOrderNo, setCopiedOrderNo] = useState<string | null>(null);

  const handleCopyOrderNo = useCallback(
    (orderNo: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (!orderNo || orderNo === '-') return;
      try {
        navigator.clipboard.writeText(orderNo);
        setCopiedOrderNo(orderNo);
        setTimeout(() => setCopiedOrderNo((prev) => (prev === orderNo ? null : prev)), 1800);
        onShowToast(`No. pesanan ${orderNo} disalin`, 'info');
      } catch {
        onShowToast('Gagal menyalin nomor pesanan', 'warning');
      }
    },
    [onShowToast]
  );
  const [resiModalOrder, setResiModalOrder] = useState<UnifiedOrderRecord | null>(null);
  const [resiInput, setResiInput] = useState('');
  const [returInvoiceInput, setReturInvoiceInput] = useState('');
  const [igMarkShipped, setIgMarkShipped] = useState(true);
  const [isSavingResi, setIsSavingResi] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);
  const isFetchingRef = useRef(false);
  const productCatalogRef = useRef(productCatalog);
  productCatalogRef.current = productCatalog;
  const allowedChannelsRef = useRef(allowedChannels);
  allowedChannelsRef.current = allowedChannels;
  const allowedChannelsSig = useMemo(() => allowedChannels.join(','), [allowedChannels]);

  const catalogLookup = useMemo(() => buildProductLookupMap(productCatalog), [productCatalog]);

  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_MODE_STORAGE_KEY, displayMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [displayMode]);

  const loadUnifiedData = useCallback(
    async (forceRefresh = false) => {
      if (isStoreUser || allowedChannelsRef.current.length === 0) return;
      if (isFetchingRef.current) return;
      isFetchingRef.current = true;
      setLoading(true);
      try {
        const res = await fetchUnifiedOrders({
          allowedChannels: allowedChannelsRef.current,
          productCatalog: productCatalogRef.current,
          forceRefresh,
        });
        setOrders(res.orders);
        setChannelErrors(res.channelErrors);
        setLastSyncedAt(Date.now());
        if (forceRefresh) {
          setArchiveExtraOrders([]);
        }
      } catch (err: unknown) {
        onShowToast((err as Error)?.message || 'Gagal memuat gabungan pesanan.', 'error');
      } finally {
        isFetchingRef.current = false;
        setLoading(false);
      }
    },
    [isStoreUser, onShowToast]
  );

  // Lazy load on first activation ONLY
  useEffect(() => {
    if (!isTabActive || isStoreUser || allowedChannels.length === 0) return;
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      loadUnifiedData(false);
    }
  }, [isTabActive, isStoreUser, allowedChannelsSig, allowedChannels.length, loadUnifiedData]);

  // Support deep-link Order ID search from Live Chat / Notification Hub
  useEffect(() => {
    if (isStoreUser) return;
    const applyOrderTarget = (detail: any) => {
      if (!detail || detail.tab !== 'all_orders' || !detail.orderId) return;
      const cleanId = String(detail.orderId).replace(/^#/, '').trim();
      if (!cleanId) return;
      setPhaseFilter('ALL');
      setChannelFilter('ALL');
      setDatePreset('ALL');
      setResiFilter('ALL');
      setCourierFilter('ALL');
      setSearchQuery(cleanId);
      setPage(1);
      if (typeof window !== 'undefined') {
        delete (window as any).__wms_pending_pesanan_target;
      }
    };

    if (typeof window !== 'undefined' && (window as any).__wms_pending_pesanan_target) {
      applyOrderTarget((window as any).__wms_pending_pesanan_target);
    }
    const onOpenTarget = (e: Event) => applyOrderTarget((e as CustomEvent)?.detail);
    window.addEventListener('wms_open_pesanan_target', onOpenTarget);
    return () => window.removeEventListener('wms_open_pesanan_target', onOpenTarget);
  }, [isStoreUser]);

  // Debounced refresh when marketplace orders mutate in-app (skip hidden tabs)
  useEffect(() => {
    if (isStoreUser) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleMutated = () => {
      if (!isTabActive || document.hidden || !hasLoadedRef.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadUnifiedData(false);
      }, 1000);
    };
    window.addEventListener('wms_online_orders_mutated', handleMutated);
    window.addEventListener('wms_universal_packing_updated', handleMutated);
    return () => {
      window.removeEventListener('wms_online_orders_mutated', handleMutated);
      window.removeEventListener('wms_universal_packing_updated', handleMutated);
      if (timer) clearTimeout(timer);
    };
  }, [isStoreUser, isTabActive, loadUnifiedData]);

  // Combine loaded orders + optional explicit archive hits without duplicates
  const combinedOrders = useMemo(() => {
    if (archiveExtraOrders.length === 0) return orders;
    const map = new Map<string, UnifiedOrderRecord>();
    for (const o of orders) map.set(o.uid, o);
    for (const o of archiveExtraOrders) {
      if (!map.has(o.uid)) map.set(o.uid, o);
    }
    return Array.from(map.values());
  }, [orders, archiveExtraOrders]);

  // Dynamic courier dropdown options
  const availableCouriers = useMemo(() => {
    const set = new Set<string>();
    for (const o of combinedOrders) {
      if (o.courierName && o.courierName !== '-') {
        set.add(o.courierName);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [combinedOrders]);

  // Date bounds in ms
  const dateBounds = useMemo(() => {
    if (datePreset === 'ALL') return { minMs: 0, maxMs: Number.MAX_SAFE_INTEGER };
    const now = new Date();
    if (datePreset === 'TODAY') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      return { minMs: start, maxMs: Number.MAX_SAFE_INTEGER };
    }
    if (datePreset === '7D') {
      return { minMs: Date.now() - 7 * 86_400_000, maxMs: Number.MAX_SAFE_INTEGER };
    }
    if (datePreset === '30D') {
      return { minMs: Date.now() - 30 * 86_400_000, maxMs: Number.MAX_SAFE_INTEGER };
    }
    const minMs = customDateFrom ? new Date(`${customDateFrom}T00:00:00`).getTime() : 0;
    const maxMs = customDateTo
      ? new Date(`${customDateTo}T23:59:59.999`).getTime()
      : Number.MAX_SAFE_INTEGER;
    return {
      minMs: Number.isNaN(minMs) ? 0 : minMs,
      maxMs: Number.isNaN(maxMs) ? Number.MAX_SAFE_INTEGER : maxMs,
    };
  }, [datePreset, customDateFrom, customDateTo]);

  // Base filtered orders (excluding phase & channel for accurate counts)
  const baseFilteredOrders = useMemo(() => {
    const q = searchQuery.trim();
    return combinedOrders.filter((o) => {
      if (datePreset !== 'ALL') {
        const ts = o.sortTs;
        if (ts > 0 && (ts < dateBounds.minMs || ts > dateBounds.maxMs)) return false;
      }
      if (resiFilter === 'NO_RESI' && o.trackingNo) return false;
      if (resiFilter === 'WITH_RESI' && !o.trackingNo) return false;
      if (courierFilter !== 'ALL' && o.courierName !== courierFilter) return false;
      if (q && !matchesUnifiedOrderSearch(o, q, catalogLookup)) return false;
      return true;
    });
  }, [
    combinedOrders,
    datePreset,
    dateBounds,
    resiFilter,
    courierFilter,
    searchQuery,
    catalogLookup,
  ]);

  const phaseCounts = useMemo(() => {
    const counts: Record<'ALL' | UnifiedOrderPhase, number> = {
      ALL: 0,
      siap_diproses: 0,
      sedang_diproses: 0,
      menunggu_pickup: 0,
      selesai: 0,
      kendala_batal: 0,
    };
    for (const o of baseFilteredOrders) {
      if (channelFilter !== 'ALL' && o.channel !== channelFilter) continue;
      counts.ALL += 1;
      counts[o.phase] += 1;
    }
    return counts;
  }, [baseFilteredOrders, channelFilter]);

  const channelCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: 0 };
    for (const ch of allowedChannels) counts[ch] = 0;
    for (const o of baseFilteredOrders) {
      if (phaseFilter !== 'ALL' && o.phase !== phaseFilter) continue;
      counts.ALL += 1;
      counts[o.channel] = (counts[o.channel] || 0) + 1;
    }
    return counts;
  }, [baseFilteredOrders, allowedChannels, phaseFilter]);

  const filteredSortedOrders = useMemo(() => {
    const list = baseFilteredOrders.filter((o) => {
      if (channelFilter !== 'ALL' && o.channel !== channelFilter) return false;
      if (phaseFilter !== 'ALL' && o.phase !== phaseFilter) return false;
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === 'OLDEST') return a.sortTs - b.sortTs;
      if (sortMode === 'CHANNEL') {
        const cmp = a.channelLabel.localeCompare(b.channelLabel);
        return cmp !== 0 ? cmp : b.sortTs - a.sortTs;
      }
      if (sortMode === 'SEQ_ASC') {
        const aSeq = a.dailySeqNo ?? Number.MAX_SAFE_INTEGER;
        const bSeq = b.dailySeqNo ?? Number.MAX_SAFE_INTEGER;
        if (aSeq !== bSeq) return aSeq - bSeq;
        return b.sortTs - a.sortTs;
      }
      return b.sortTs - a.sortTs;
    });
    return sorted;
  }, [baseFilteredOrders, channelFilter, phaseFilter, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filteredSortedOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredSortedOrders.slice(start, start + PAGE_SIZE);
  }, [filteredSortedOrders, safePage]);

  // Reset to page 1 on filter changes
  useEffect(() => {
    setPage(1);
  }, [
    phaseFilter,
    channelFilter,
    searchQuery,
    datePreset,
    customDateFrom,
    customDateTo,
    resiFilter,
    courierFilter,
    sortMode,
  ]);

  if (isStoreUser) {
    return null;
  }

  const activeSecondaryFilterCount =
    (datePreset !== 'ALL' ? 1 : 0) +
    (resiFilter !== 'ALL' ? 1 : 0) +
    (courierFilter !== 'ALL' ? 1 : 0) +
    (sortMode !== 'NEWEST' ? 1 : 0);

  const handleOpenResiModal = (order: UnifiedOrderRecord) => {
    setResiModalOrder(order);
    setResiInput(order.trackingNo || '');
    setReturInvoiceInput(order.rawRetur?.no_invoice_return || '');
    setIgMarkShipped(true);
  };

  const handleSaveResi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!resiModalOrder) return;
    setIsSavingResi(true);
    try {
      const result = await updateUnifiedOrderResi({
        order: resiModalOrder,
        newResi: resiInput,
        actor: actorName,
        markIgLiveShipped: igMarkShipped,
        returInvoiceReturn: returInvoiceInput,
        catalogLookup,
      });
      if (!result.success) {
        onShowToast(result.message, 'error');
        return;
      }
      if (result.updatedOrder) {
        const nextOrd = result.updatedOrder;
        setOrders((prev) => prev.map((o) => (o.uid === nextOrd.uid ? nextOrd : o)));
        setArchiveExtraOrders((prev) => prev.map((o) => (o.uid === nextOrd.uid ? nextOrd : o)));
        if (detailOrder && detailOrder.uid === nextOrd.uid) {
          setDetailOrder(nextOrd);
        }
      }
      onShowToast(result.message, 'success');
      setResiModalOrder(null);
    } catch (err: unknown) {
      onShowToast((err as Error)?.message || 'Gagal menyimpan nomor resi.', 'error');
    } finally {
      setIsSavingResi(false);
    }
  };

  const handleSearchOldArchive = async () => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      onShowToast('Ketik minimal 3 karakter untuk mencari di arsip lama.', 'info');
      return;
    }
    setSearchingArchive(true);
    try {
      const hits = await searchUnifiedOnlineArchive({
        allowedChannels,
        query: q,
        productCatalog,
      });
      setArchiveExtraOrders(hits);
      if (hits.length === 0) {
        onShowToast('Tidak ditemukan pesanan tambahan di arsip marketplace.', 'info');
      } else {
        onShowToast(`Menemukan ${hits.length} pesanan dari arsip marketplace.`, 'success');
      }
    } catch (err: unknown) {
      onShowToast((err as Error)?.message || 'Gagal mencari arsip lama.', 'error');
    } finally {
      setSearchingArchive(false);
    }
  };

  const handleJumpToChannel = (order: UnifiedOrderRecord) => {
    if (order.channel === 'retur') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('wms_open_resolusi_tab', { detail: { tab: 'retur' } }));
        window.dispatchEvent(
          new CustomEvent('wms_navigate_page', { detail: { page: 'pusat_resolusi' } })
        );
      }
      return;
    }
    if (order.channel === 'manual' || order.channel === 'alter') {
      onOpenChannelTab('manual_shipment', {
        manualOrderType: order.channel === 'alter' ? 'alteration_repair' : 'manual_shipment',
      });
      return;
    }
    onOpenChannelTab(order.channel);
  };

  const handleCopyText = async (text: string, id: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      onShowToast('Gagal menyalin teks.', 'warning');
    }
  };

  const handleExportCsv = () => {
    if (filteredSortedOrders.length === 0) {
      onShowToast('Tidak ada data pesanan untuk diekspor.', 'warning');
      return;
    }
    const headers = [
      'Kanal',
      'Sub Sumber',
      'No Pesanan',
      'No Referensi',
      'No Urut',
      'Batch',
      'Status',
      'Fase',
      'No Resi',
      'Ekspedisi',
      'Customer',
      'No HP',
      'SKU',
      'Produk',
      'Qty Total',
      'Waktu Update',
    ];
    const rows = filteredSortedOrders.map((o) => [
      o.channelLabel,
      o.subSourceLabel || '',
      o.orderNo,
      o.referenceOrderNo || '',
      o.dailySeqNo ? `#${o.dailySeqNo}` : '',
      o.batchId || '',
      o.statusLabel,
      UNIFIED_PHASE_META[o.phase].label,
      o.trackingNo || '',
      o.courierName,
      o.customerName,
      o.customerPhone,
      o.items.map((it) => `${it.sku} (${it.size}) x${it.qty}`).join('; '),
      o.items.map((it) => it.nama_produk).join('; '),
      o.totalQty,
      o.updatedAt || o.createdAt,
    ]);
    const csv =
      '\uFEFF' +
      [headers.map(csvEscapeCell).join(','), ...rows.map((r) => r.map(csvEscapeCell).join(','))].join(
        '\r\n'
      );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `semua-pesanan-${getLocalYmd(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast(`Berhasil mengekspor ${filteredSortedOrders.length} pesanan.`, 'success');
  };

  const resetAllFilters = () => {
    setPhaseFilter('ALL');
    setChannelFilter('ALL');
    setSearchQuery('');
    setDatePreset('ALL');
    setCustomDateFrom('');
    setCustomDateTo('');
    setResiFilter('ALL');
    setCourierFilter('ALL');
    setSortMode('NEWEST');
  };

  const errorChannels = Object.entries(channelErrors).filter(([, v]) => Boolean(v));
  const hasMarketplaceChannel = allowedChannels.some((ch) =>
    ['shopee', 'tiktok', 'website', 'woocommerce'].includes(ch)
  );

  return (
    <div className="w-full max-w-full space-y-3">
      {/* Header & Primary Controls */}
      <div className="bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-[220px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                Semua Pesanan Lintas Kanal
              </h2>
              <PageInfoButton title="Semua Pesanan Lintas Kanal">
                <p>
                  Gabungan aktif semua kanal pesanan &amp; retur. Klik nomor pesanan untuk detail atau perbarui resi langsung.
                </p>
              </PageInfoButton>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                {filteredSortedOrders.length.toLocaleString('id-ID')} pesanan
              </span>
              {lastSyncedAt > 0 && (
                <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                  · Sinkron {formatDateTimeShort(new Date(lastSyncedAt).toISOString())}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5">
              <button
                type="button"
                onClick={() => setDisplayMode('table')}
                className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                  displayMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
                title="Tampilan Tabel"
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('card')}
                className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                  displayMode === 'card'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
                title="Tampilan Kartu"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kartu</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ekspor CSV</span>
            </button>

            <button
              type="button"
              onClick={() => loadUnifiedData(true)}
              disabled={loading}
              className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Sinkron</span>
            </button>
          </div>
        </div>

        {errorChannels.length > 0 && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Sebagian kanal gagal dimuat ({errorChannels.map(([k]) => UNIFIED_CHANNEL_META[k as UnifiedOrderChannel]?.shortLabel || k).join(', ')}). Klik Sinkron untuk coba ulang.
            </span>
          </div>
        )}

        {/* Phase Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {PHASE_FILTERS.map((pf) => {
            const active = phaseFilter === pf.id;
            const cnt = phaseCounts[pf.id] ?? 0;
            return (
              <button
                key={pf.id}
                type="button"
                onClick={() => setPhaseFilter(pf.id)}
                className={`h-8 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{pf.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>

        {/* Channel Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setChannelFilter('ALL')}
            className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer border transition-colors ${
              channelFilter === 'ALL'
                ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:border-slate-200'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>Semua Kanal</span>
            <span className="font-mono opacity-80">({channelCounts.ALL ?? 0})</span>
          </button>

          {allowedChannels.map((ch) => {
            const meta = UNIFIED_CHANNEL_META[ch];
            const active = channelFilter === ch;
            const cnt = channelCounts[ch] ?? 0;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(active ? 'ALL' : ch)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer border transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                    : `${meta.badgeClass} hover:opacity-90`
                }`}
              >
                <span>{meta.shortLabel}</span>
                <span className="font-mono">({cnt})</span>
              </button>
            );
          })}
        </div>

        {/* Search + Desktop Secondary Filters + Mobile Filter Sheet Trigger */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari No. Pesanan, Resi, Customer, HP, SKU, atau Produk..."
              className="w-full h-10 pl-9 pr-8 text-xs bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {hasMarketplaceChannel && searchQuery.trim().length >= 3 && (
            <button
              type="button"
              onClick={handleSearchOldArchive}
              disabled={searchingArchive}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Cari data lama Shopee/TikTok/Website/WooCommerce yang tidak masuk cache aktif"
            >
              {searchingArchive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              <span>Cari Arsip Lama</span>
            </button>
          )}

          {/* Mobile Filter Trigger */}
          <button
            type="button"
            onClick={() => setIsMobileFilterOpen(true)}
            className="md:hidden h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter</span>
            {activeSecondaryFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-mono">
                {activeSecondaryFilterCount}
              </span>
            )}
          </button>

          {/* Desktop Quick Filters */}
          <div className="hidden md:flex flex-wrap items-center gap-1.5">
            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DateRangePreset)}
              className="h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs font-semibold text-slate-700 dark:text-slate-200"
              aria-label="Filter Periode"
            >
              <option value="ALL">Semua Tanggal</option>
              <option value="TODAY">Hari Ini</option>
              <option value="7D">7 Hari Terakhir</option>
              <option value="30D">30 Hari Terakhir</option>
              <option value="CUSTOM">Pilih Tanggal</option>
            </select>

            <select
              value={resiFilter}
              onChange={(e) => setResiFilter(e.target.value as ResiFilterMode)}
              className="h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs font-semibold text-slate-700 dark:text-slate-200"
              aria-label="Filter Status Resi"
            >
              <option value="ALL">Semua Resi</option>
              <option value="NO_RESI">Belum Ada Resi</option>
              <option value="WITH_RESI">Ada Resi</option>
            </select>

            <select
              value={courierFilter}
              onChange={(e) => setCourierFilter(e.target.value)}
              className="h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[160px]"
              aria-label="Filter Ekspedisi"
            >
              <option value="ALL">Semua Ekspedisi</option>
              {availableCouriers.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs font-semibold text-slate-700 dark:text-slate-200"
              aria-label="Urutkan"
            >
              <option value="NEWEST">Terbaru</option>
              <option value="OLDEST">Terlama</option>
              <option value="CHANNEL">Kanal</option>
              <option value="SEQ_ASC">No. Urut #</option>
            </select>

            {(activeSecondaryFilterCount > 0 || channelFilter !== 'ALL' || phaseFilter !== 'ALL' || searchQuery) && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="h-10 px-2.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {datePreset === 'CUSTOM' && (
          <div className="hidden md:grid grid-cols-2 max-w-md gap-2 items-end pt-1">
            <div>
              <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">Dari</label>
              <input
                type="date"
                value={customDateFrom}
                onChange={(e) => setCustomDateFrom(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">Sampai</label>
              <input
                type="date"
                value={customDateTo}
                onChange={(e) => setCustomDateTo(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      {loading && orders.length === 0 ? (
        <div className="py-16 bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
          <span>Memuat pesanan dari semua kanal...</span>
        </div>
      ) : pagedOrders.length === 0 ? (
        <div className="py-14 px-4 bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl text-center space-y-2.5">
          <Package className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Tidak Ada Pesanan yang Cocok
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Ubah kata kunci pencarian, kanal, atau filter status untuk melihat pesanan lainnya.
          </p>
          {hasMarketplaceChannel && searchQuery.trim().length >= 3 && (
            <button
              type="button"
              onClick={handleSearchOldArchive}
              disabled={searchingArchive}
              className="mt-1 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Cari di Arsip Lama</span>
            </button>
          )}
        </div>
      ) : displayMode === 'table' ? (
        <div className="bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {/* MOBILE APP LIST (< md): Daftar Pesanan Semua Kanal */}
          <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
            {pagedOrders.map((o) => {
              const chMeta = UNIFIED_CHANNEL_META[o.channel];
              const phMeta = UNIFIED_PHASE_META[o.phase];
              const firstItem = o.items[0];
              const extraItemsCount = Math.max(0, o.items.length - 1);

              return (
                <div
                  key={`m_${o.uid}`}
                  onClick={() => setDetailOrder(o)}
                  className="px-3.5 py-3 space-y-2 active:bg-slate-50 dark:active:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  {/* Line 1: Channel + Seq + Status + Time */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span
                        className={`px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold shrink-0 ${chMeta.badgeClass}`}
                      >
                        {chMeta.shortLabel}
                      </span>
                      {o.dailySeqNo != null && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-mono text-[10px] font-bold shrink-0">
                          #{o.dailySeqNo}
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {formatDateTimeShort(o.updatedAt || o.createdAt)}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${phMeta.badgeClass}`}
                    >
                      {o.statusLabel}
                    </span>
                  </div>

                  {/* Line 2: Order No (Copyable) + Customer */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="font-mono text-[12.5px] font-bold text-slate-900 dark:text-white truncate">
                          {o.orderNo}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleCopyOrderNo(o.orderNo, e)}
                          className="p-1 text-slate-400 active:text-indigo-600 rounded cursor-pointer shrink-0"
                          title="Salin nomor pesanan"
                          aria-label={`Salin ${o.orderNo}`}
                        >
                          {copiedOrderNo === o.orderNo ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <div className="text-[11.5px] text-slate-600 dark:text-slate-300 truncate">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">{o.customerName}</span>
                        {o.customerPhone && (
                          <span className="font-mono text-slate-500 dark:text-slate-400"> · {o.customerPhone}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Line 3: Product Summary */}
                  {firstItem && (
                    <div className="rounded-xl bg-slate-50/90 dark:bg-[#0E1420] border border-slate-100 dark:border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px]">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {firstItem.nama_produk}
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {firstItem.sku}
                          {firstItem.size && firstItem.size !== 'Default' ? ` · ${firstItem.size}` : ''}
                        </div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="font-bold text-slate-900 dark:text-white">
                          ×{firstItem.qty}
                        </div>
                        {extraItemsCount > 0 && (
                          <div className="text-[10px] font-sans font-bold text-indigo-600 dark:text-indigo-400">
                            +{extraItemsCount} item ({o.totalQty})
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Line 4: Courier + Resi + Quick Actions */}
                  <div
                    className="flex items-center justify-between gap-2 pt-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                        <Truck className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{o.courierName}</span>
                      </div>
                      <div className="text-[11px] truncate">
                        {o.trackingNo ? (
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {o.trackingNo}
                          </span>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">
                            Belum ada resi
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {o.canUpdateResi && (
                        <button
                          type="button"
                          onClick={() => handleOpenResiModal(o)}
                          className="h-8 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          {o.trackingNo ? 'Ubah Resi' : 'Isi Resi'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleJumpToChannel(o)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 active:scale-95 cursor-pointer whitespace-nowrap"
                        title={`Buka di tab ${o.channelLabel}`}
                      >
                        <span>Tab</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block w-full overflow-x-auto">
            <table className="w-full min-w-[980px] lg:table-fixed [&_th]:overflow-hidden [&_td]:overflow-hidden text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0E1420] border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 w-[19%]">Kanal &amp; No. Order</th>
                  <th className="py-2.5 px-3 w-[18%]">Status &amp; Resi</th>
                  <th className="py-2.5 px-3 w-[19%]">Customer &amp; Ekspedisi</th>
                  <th className="py-2.5 px-3 w-[25%]">Produk &amp; SKU</th>
                  <th className="py-2.5 px-3 w-[9%]">Update</th>
                  <th className="py-2.5 px-3 w-[10%] text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {pagedOrders.map((o, idx) => {
                  const chMeta = UNIFIED_CHANNEL_META[o.channel];
                  const phMeta = UNIFIED_PHASE_META[o.phase];
                  const firstItem = o.items[0];
                  const extraItemsCount = Math.max(0, o.items.length - 1);

                  return (
                    <tr
                      key={o.uid}
                      className={`transition-colors hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 ${
                        idx % 2 === 1 ? 'bg-slate-50/40 dark:bg-slate-900/20' : ''
                      }`}
                    >
                      {/* Kanal & Order No */}
                      <td className="py-2.5 px-3 align-top">
                        <div className="flex flex-wrap items-center gap-1 mb-1">
                          <span
                            className={`px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold ${chMeta.badgeClass}`}
                          >
                            {chMeta.shortLabel}
                          </span>
                          {o.subSourceLabel && (
                            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
                              {o.subSourceLabel}
                            </span>
                          )}
                          {o.dailySeqNo != null && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-mono text-[10px] font-bold">
                              #{o.dailySeqNo}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(o)}
                            className="font-mono font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline text-left truncate cursor-pointer"
                            title="Klik untuk melihat detail pesanan"
                          >
                            {o.orderNo}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleCopyOrderNo(o.orderNo, e)}
                            className="p-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded cursor-pointer shrink-0 transition-colors"
                            title="Salin nomor pesanan"
                            aria-label={`Salin ${o.orderNo}`}
                          >
                            {copiedOrderNo === o.orderNo ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {o.referenceOrderNo && (
                          <div className="text-[10.5px] font-mono text-slate-500 truncate">
                            Asal: {o.referenceOrderNo}
                          </div>
                        )}
                        {o.batchId && (
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {o.batchId}
                          </div>
                        )}
                      </td>

                      {/* Status & Resi */}
                      <td className="py-2.5 px-3 align-top space-y-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${phMeta.badgeClass}`}
                        >
                          {o.statusLabel}
                        </span>
                        <div className="flex items-center gap-1">
                          {o.trackingNo ? (
                            <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate">
                              {o.trackingNo}
                            </span>
                          ) : (
                            <span className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                              Belum ada resi
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Customer & Ekspedisi */}
                      <td className="py-2.5 px-3 align-top space-y-0.5">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {o.customerName}
                        </div>
                        {o.customerPhone && (
                          <div className="font-mono text-[11px] text-slate-500 truncate">
                            {o.customerPhone}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate flex items-center gap-1">
                          <Truck className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{o.courierName}</span>
                        </div>
                      </td>

                      {/* Produk & SKU */}
                      <td className="py-2.5 px-3 align-top space-y-0.5">
                        {firstItem ? (
                          <>
                            <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {firstItem.nama_produk}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                              <span className="font-mono text-slate-700 dark:text-slate-300 truncate">
                                {firstItem.sku}
                              </span>
                              <span className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px]">
                                {firstItem.size}
                              </span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                ×{firstItem.qty}
                              </span>
                            </div>
                            {extraItemsCount > 0 && (
                              <div className="text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400">
                                +{extraItemsCount} item lainnya (Total {o.totalQty} pcs)
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* Update Time */}
                      <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateTimeShort(o.updatedAt || o.createdAt)}
                      </td>

                      {/* Actions */}
                      <td
                        className="py-2.5 px-3 align-top text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-col items-end gap-1">
                          {o.canUpdateResi && (
                            <button
                              type="button"
                              onClick={() => handleOpenResiModal(o)}
                              className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                            >
                              {o.trackingNo ? 'Ubah Resi' : 'Isi Resi'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleJumpToChannel(o)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            title={`Buka di tab ${o.channelLabel}`}
                          >
                            <span>Buka Tab</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Card View (Mobile-Native & Desktop Card Grid) */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {pagedOrders.map((o) => {
            const chMeta = UNIFIED_CHANNEL_META[o.channel];
            const phMeta = UNIFIED_PHASE_META[o.phase];
            const firstItem = o.items[0];
            const extraItemsCount = Math.max(0, o.items.length - 1);

            return (
              <div
                key={o.uid}
                className="p-3.5 rounded-2xl bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 space-y-2.5 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${chMeta.badgeClass}`}
                      >
                        {chMeta.shortLabel}
                      </span>
                      {o.subSourceLabel && (
                        <span className="text-[10.5px] text-slate-500 truncate max-w-[110px]">
                          {o.subSourceLabel}
                        </span>
                      )}
                      {o.dailySeqNo != null && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-mono text-[10px] font-bold">
                          #{o.dailySeqNo}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => setDetailOrder(o)}
                        className="font-mono font-bold text-xs text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline text-left truncate cursor-pointer"
                        title="Klik untuk melihat detail pesanan"
                      >
                        {o.orderNo}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleCopyOrderNo(o.orderNo, e)}
                        className="p-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded cursor-pointer shrink-0 transition-colors"
                        title="Salin nomor pesanan"
                        aria-label={`Salin ${o.orderNo}`}
                      >
                        {copiedOrderNo === o.orderNo ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${phMeta.badgeClass}`}
                  >
                    {o.statusLabel}
                  </span>
                </div>

                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                    {o.customerName}
                    {o.customerPhone ? ` · ${o.customerPhone}` : ''}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                    <span className="truncate">{o.courierName}</span>
                    <span className="font-mono shrink-0">
                      {formatDateTimeShort(o.updatedAt || o.createdAt)}
                    </span>
                  </div>
                </div>

                {firstItem && (
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-100 dark:border-slate-800 text-[11px] space-y-0.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {firstItem.nama_produk}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-slate-500">
                      <span className="font-mono truncate">
                        {firstItem.sku} · {firstItem.size}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0">
                        {extraItemsCount > 0
                          ? `${o.items.length} SKU (${o.totalQty} pcs)`
                          : `×${firstItem.qty}`}
                      </span>
                    </div>
                  </div>
                )}

                <div
                  className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="min-w-0 font-mono text-[11px]">
                    {o.trackingNo ? (
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                        Resi: {o.trackingNo}
                      </span>
                    ) : (
                      <span className="font-sans font-semibold text-rose-600 dark:text-rose-400">
                        Belum ada resi
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {o.canUpdateResi && (
                      <button
                        type="button"
                        onClick={() => handleOpenResiModal(o)}
                        className="min-h-[36px] px-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
                      >
                        {o.trackingNo ? 'Ubah Resi' : 'Isi Resi'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleJumpToChannel(o)}
                      className="min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Buka Tab</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {filteredSortedOrders.length > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl text-xs">
          <span className="text-slate-500 dark:text-slate-400 font-mono">
            Halaman {safePage} dari {totalPages} · {filteredSortedOrders.length.toLocaleString('id-ID')} pesanan
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}

      {/* Mobile Filter Bottom Sheet */}
      {isMobileFilterOpen && (
        <div
          onClick={() => setIsMobileFilterOpen(false)}
          className="fixed inset-0 z-50 md:hidden bg-slate-900/60 backdrop-blur-xs flex items-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] bg-white dark:bg-[#131d31] rounded-t-3xl border-t border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
          >
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Filter className="w-4 h-4 text-indigo-600" />
                <span>Filter &amp; Urutkan</span>
              </div>
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                Reset Semua
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto text-xs">
              <div className="space-y-1.5">
                <div className="font-bold text-slate-600 dark:text-slate-300">Periode</div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['ALL', 'Semua'],
                      ['TODAY', 'Hari Ini'],
                      ['7D', '7 Hari'],
                      ['30D', '30 Hari'],
                      ['CUSTOM', 'Pilih Tanggal'],
                    ] as Array<[DateRangePreset, string]>
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDatePreset(val)}
                      className={`px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                        datePreset === val
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {datePreset === 'CUSTOM' && (
                  <div className="grid grid-cols-2 gap-2 items-end pt-1">
                    <div>
                      <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">Dari</label>
                      <input
                        type="date"
                        value={customDateFrom}
                        onChange={(e) => setCustomDateFrom(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">Sampai</label>
                      <input
                        type="date"
                        value={customDateTo}
                        onChange={(e) => setCustomDateTo(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-slate-600 dark:text-slate-300">Status Resi</div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['ALL', 'Semua'],
                      ['NO_RESI', 'Belum Ada Resi'],
                      ['WITH_RESI', 'Ada Resi'],
                    ] as Array<[ResiFilterMode, string]>
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setResiFilter(val)}
                      className={`px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                        resiFilter === val
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-600 dark:text-slate-300">Ekspedisi</label>
                <select
                  value={courierFilter}
                  onChange={(e) => setCourierFilter(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] text-xs font-semibold"
                >
                  <option value="ALL">Semua Ekspedisi</option>
                  {availableCouriers.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-slate-600 dark:text-slate-300">Urutkan</div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['NEWEST', 'Terbaru'],
                      ['OLDEST', 'Terlama'],
                      ['CHANNEL', 'Kanal'],
                      ['SEQ_ASC', 'No. Urut #'],
                    ] as Array<[SortMode, string]>
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSortMode(val)}
                      className={`px-3 py-2 rounded-xl border font-bold cursor-pointer ${
                        sortMode === val
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold cursor-pointer"
              >
                Tampilkan {filteredSortedOrders.length.toLocaleString('id-ID')} Pesanan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Update Resi Modal */}
      {resiModalOrder && (
        <div
          onClick={() => !isSavingResi && setResiModalOrder(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={handleSaveResi}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-[#0E1420]">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {resiModalOrder.trackingNo ? 'Ubah Nomor Resi' : 'Input Nomor Resi'}
                </h3>
                <p className="text-[11px] font-mono text-slate-500 truncate">
                  {resiModalOrder.channelLabel} · {resiModalOrder.orderNo}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingResi}
                onClick={() => setResiModalOrder(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Nomor Resi Pengiriman
                </label>
                <input
                  type="text"
                  autoFocus
                  value={resiInput}
                  onChange={(e) => setResiInput(e.target.value.toUpperCase())}
                  placeholder="Scan atau ketik nomor resi..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {resiModalOrder.channel === 'retur' && (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    No. Invoice Return DealPOS (Opsional)
                  </label>
                  <input
                    type="text"
                    value={returInvoiceInput}
                    onChange={(e) => setReturInvoiceInput(e.target.value)}
                    placeholder="Contoh: INV-RET-..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1420] font-mono text-slate-900 dark:text-white"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Menyimpan resi pengganti otomatis menandai retur sebagai Dikirim / Selesai.
                  </p>
                </div>
              )}

              {resiModalOrder.channel === 'iglive' &&
                (resiModalOrder.rawStatus === 'siap_diproses' ||
                  resiModalOrder.rawStatus === 'diproses') && (
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={igMarkShipped}
                      onChange={(e) => setIgMarkShipped(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Sekaligus tandai status Dikirim</span>
                  </label>
                )}

              {(resiModalOrder.channel === 'manual' || resiModalOrder.channel === 'alter') && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Jika resi terisi, status pesanan otomatis diperbarui menjadi Dikirim.
                </p>
              )}

              {['website', 'woocommerce'].includes(resiModalOrder.channel) && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Resi diperbarui langsung beserta catatan riwayat tanpa melompati tahap packing.
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingResi}
                onClick={() => setResiModalOrder(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingResi}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingResi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{isSavingResi ? 'Menyimpan...' : 'Simpan Resi'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unified Detail Modal */}
      {detailOrder && (
        <div
          onClick={() => setDetailOrder(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-2xl max-h-[92dvh] bg-white dark:bg-[#131d31] rounded-t-3xl md:rounded-2xl border-t md:border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${
                      UNIFIED_CHANNEL_META[detailOrder.channel].badgeClass
                    }`}
                  >
                    {detailOrder.channelLabel}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                      UNIFIED_PHASE_META[detailOrder.phase].badgeClass
                    }`}
                  >
                    {detailOrder.statusLabel}
                  </span>
                  {detailOrder.dailySeqNo != null && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-mono text-[10px] font-bold">
                      #{detailOrder.dailySeqNo}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black font-mono text-slate-900 dark:text-white truncate">
                    {detailOrder.orderNo}
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleCopyText(detailOrder.orderNo, 'detail-order-no')}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    title="Salin No. Pesanan"
                  >
                    {copiedId === 'detail-order-no' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                    Customer &amp; Alamat
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {detailOrder.customerName}
                    {detailOrder.buyerUsername ? ` (${detailOrder.buyerUsername})` : ''}
                  </div>
                  {detailOrder.customerPhone && (
                    <div className="font-mono text-slate-600 dark:text-slate-300">
                      {detailOrder.customerPhone}
                    </div>
                  )}
                  {detailOrder.customerAddress && (
                    <div className="text-slate-500 dark:text-slate-400 leading-relaxed">
                      {detailOrder.customerAddress}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                    Pengiriman &amp; Resi
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {detailOrder.courierName}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">Resi:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {detailOrder.trackingNo || '-'}
                    </span>
                    {detailOrder.trackingNo && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(detailOrder.trackingNo, 'detail-resi')}
                        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        title="Salin Resi"
                      >
                        {copiedId === 'detail-resi' ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                  {detailOrder.referenceOrderNo && (
                    <div className="font-mono text-[11px] text-slate-500">
                      Pesanan Asal: {detailOrder.referenceOrderNo}
                    </div>
                  )}
                  {detailOrder.batchId && (
                    <div className="font-mono text-[11px] text-slate-500">
                      Batch / SJ: {detailOrder.batchId}
                    </div>
                  )}
                </div>
              </div>

              {detailOrder.notes && (
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200">
                  <strong>Catatan:</strong> {detailOrder.notes}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                  <span>
                    {detailOrder.channel === 'retur' ? 'Produk Pengganti / Retur' : 'Daftar Produk'} (
                    {detailOrder.items.length} SKU)
                  </span>
                  <span className="font-mono">Total: {detailOrder.totalQty} pcs</span>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {detailOrder.items.map((it, idx) => (
                    <div
                      key={`${it.sku}-${idx}`}
                      className="p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {it.nama_produk}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <span className="font-mono">{it.sku}</span>
                          <span>· Size</span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                            {it.size}
                          </span>
                          {it.note && <span className="text-amber-600">· {it.note}</span>}
                        </div>
                      </div>
                      <span className="font-mono font-black text-slate-900 dark:text-white shrink-0">
                        ×{it.qty}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] flex flex-wrap items-center justify-end gap-2 shrink-0">
              {detailOrder.canUpdateResi && (
                <button
                  type="button"
                  onClick={() => handleOpenResiModal(detailOrder)}
                  className="px-3.5 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold cursor-pointer"
                >
                  {detailOrder.trackingNo ? 'Ubah Resi' : 'Isi Resi'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = detailOrder;
                  setDetailOrder(null);
                  handleJumpToChannel(target);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Buka di Tab {detailOrder.channelLabel}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
