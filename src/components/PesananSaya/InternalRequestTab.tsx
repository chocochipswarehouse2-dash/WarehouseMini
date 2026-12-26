import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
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
} from 'lucide-react';
import { ProductItem, UserSession } from '../../types';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';
import {
  bulkUpdateInternalShipmentStatus,
  deleteDraftShipments,
  fetchInternalRequestLiveStockForAdmin,
  fetchInternalRequestsData,
  INTERNAL_REQUEST_CATEGORIES,
  INTERNAL_REQUEST_STATUS_META,
  InternalRequestCategory,
  InternalRequestHeader,
  InternalRequestShipment,
  InternalRequestStockInfo,
  InternalRequestWmsStatus,
  submitDraftShipmentsToWarehouse,
} from '../../services/internalRequestService';
import { canProcessInternalRequestWarehouse } from '../../services/permissions';
import { downloadInternalRequestExcelTemplate } from '../../utils/internalRequestExcel';
import { InternalRequestCreateModal } from './InternalRequestCreateModal';
import {
  InternalRequestBulkApplyItemModal,
  InternalRequestDetailModal,
  InternalRequestReturnNoticeModal,
  InternalRequestSjDealposModal,
} from './InternalRequestModals';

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
  | 'dalam_pengiriman'
  | 'selesai'
  | 'return_flagged'
  | 'cancelled';

function getWibTodayKey(): string {
  const wibMs = Date.now() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

function getDeadlineBadge(targetDate: string | undefined, status: InternalRequestWmsStatus): {
  label: string;
  className: string;
} | null {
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
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const [requests, setRequests] = useState<InternalRequestHeader[]>([]);
  const [shipments, setShipments] = useState<InternalRequestShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const hasLoadedRef = useRef(false);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InternalRequestCategory>('all');
  const [groupMode, setGroupMode] = useState<'shipment' | 'campaign'>('shipment');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'card' : 'table'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Admin-only live stock map (NEVER populated for Marketing)
  const [stockMap, setStockMap] = useState<Map<string, InternalRequestStockInfo>>(new Map());
  const [checkingStock, setCheckingStock] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [appendTargetHeader, setAppendTargetHeader] = useState<InternalRequestHeader | null>(null);
  const [detailShipment, setDetailShipment] = useState<InternalRequestShipment | null>(null);
  const [returnShipment, setReturnShipment] = useState<InternalRequestShipment | null>(null);
  const [showSjModal, setShowSjModal] = useState(false);
  const [showBulkApplyModal, setShowBulkApplyModal] = useState(false);

  const loadData = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    try {
      const ds = await fetchInternalRequestsData(forceRefresh);
      setRequests(ds.requests);
      setShipments(ds.shipments);
      setTableMissing(ds.tableMissing);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memuat data Internal Request.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    if (!isTabActive) return;
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      loadData(false);
    }
  }, [isTabActive, loadData]);

  useEffect(() => {
    const onUpdated = () => {
      loadData(false);
    };
    window.addEventListener('wms_internal_requests_updated', onUpdated);
    return () => window.removeEventListener('wms_internal_requests_updated', onUpdated);
  }, [loadData]);

  // Bersihkan centang saat pindah tab status agar tidak salah aksi lintas Draft vs Aktif
  useEffect(() => {
    setSelectedIds(new Set());
  }, [statusFilter]);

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
      } else if (s.wms_status === 'ready_pickup' || s.wms_status === 'shipped') dalam_pengiriman += 1;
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
      dalam_pengiriman,
      selesai,
      return_flagged,
      cancelled,
      pending_changes,
      pending_returns,
      on_hold_count,
    };
  }, [shipments]);

  const filteredShipments = useMemo(() => {
    const tokens = deferredSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return shipments.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (statusFilter === 'draft') {
        if (s.wms_status !== 'draft') return false;
      } else {
        // Semua tab selain Draft tidak pernah menampilkan item Draft
        if (s.wms_status === 'draft') return false;
        if (statusFilter === 'siap_diproses' && s.wms_status !== 'ready' && s.wms_status !== 'submitted') return false;
        if (statusFilter === 'sedang_diproses' && s.wms_status !== 'processing' && s.wms_status !== 'on_hold') return false;
        if (statusFilter === 'dalam_pengiriman' && s.wms_status !== 'ready_pickup' && s.wms_status !== 'shipped') return false;
        if (statusFilter === 'selesai' && s.wms_status !== 'delivered') return false;
        if (statusFilter === 'return_flagged' && !(s.return_notice?.flagged && s.return_notice.status !== 'cancelled')) return false;
        if (statusFilter === 'cancelled' && s.wms_status !== 'cancelled') return false;
      }

      if (tokens.length > 0) {
        const hdr = requestByIdMap.get(s.request_id);
        const hay = [
          s.shipment_no,
          s.request_no,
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
  }, [shipments, statusFilter, categoryFilter, deferredSearch, requestByIdMap]);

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

  const isDraftTab = statusFilter === 'draft';
  const showCheckboxes = isDraftTab || isAdmin;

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

  const handleCheckStockAdmin = async (targets?: InternalRequestShipment[]) => {
    if (!isAdmin) return;
    const scope = targets && targets.length > 0 ? targets : filteredShipments;
    if (scope.length === 0) return;
    setCheckingStock(true);
    try {
      const nextMap = await fetchInternalRequestLiveStockForAdmin(scope, productCatalog, session);
      setStockMap(nextMap);
      onShowToast(`Stok live diperiksa untuk ${nextMap.size} SKU jualan aktif.`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memeriksa stok live.', 'error');
    } finally {
      setCheckingStock(false);
    }
  };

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

  const handleSubmitSelectedDrafts = async () => {
    if (selectedReadyDrafts.length === 0) {
      onShowToast('Pilih Draft yang sudah memiliki produk terlebih dahulu.', 'warning');
      return;
    }
    const skippedCount = selectedShipments.length - selectedReadyDrafts.length;
    setBusyAction(true);
    try {
      const sent = await submitDraftShipmentsToWarehouse(
        selectedReadyDrafts.map((s) => s.id),
        session
      );
      setSelectedIds(new Set());
      onShowToast(
        `${sent} paket dikirim ke Siap Diproses Warehouse.${skippedCount > 0 ? ` (${skippedCount} Draft belum berisi produk dilewati)` : ''}`,
        'success'
      );
      await loadData(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim Draft ke Warehouse.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteSelectedDrafts = async () => {
    const draftIds = selectedShipments.filter((s) => s.wms_status === 'draft').map((s) => s.id);
    if (draftIds.length === 0) return;
    if (!window.confirm(`Hapus permanen ${draftIds.length} data Draft terpilih?`)) return;
    setBusyAction(true);
    try {
      const delCount = await deleteDraftShipments(draftIds, session);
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

  const renderStockSummaryCell = (s: InternalRequestShipment) => {
    if (!isAdmin || isDraftTab) return null;
    const catItems = (s.items || []).filter(
      (it) => it.item_type === 'catalog' && it.item_status !== 'cancelled'
    );
    if (catItems.length === 0) {
      return <span className="text-[11px] text-slate-400">Non-jualan</span>;
    }
    const anyChecked = catItems.some((it) => stockMap.has(it.sku));
    if (!anyChecked) {
      return <span className="text-[11px] text-slate-400">Belum dicek</span>;
    }
    let readyCount = 0;
    let storeHintCount = 0;
    let emptyCount = 0;
    for (const it of catItems) {
      const info = stockMap.get(it.sku);
      if (!info) continue;
      if (info.warehouseTotalQty >= it.qty) readyCount += 1;
      else if (info.storeStocks.length > 0) storeHintCount += 1;
      else emptyCount += 1;
    }
    return (
      <div className="flex flex-wrap gap-1 text-[10px] font-bold">
        {readyCount > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
            Ready {readyCount}
          </span>
        )}
        {storeHintCount > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
            Store {storeHintCount}
          </span>
        )}
        {emptyCount > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300">
            Kosong {emptyCount}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Header Anti-Collision Flexbox */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-[240px] flex-1">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
            Internal Request
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAdmin
              ? 'Kelola permintaan Endorsement, Affiliate, KOL, Hamper, Event & proses gudang / SJ DealPOS.'
              : 'Siapkan Draft penerima, lengkapi produk, & kirim permintaan Endorsement, KOL, Hamper, atau Event ke gudang.'}
          </p>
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
                  loadData(true);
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
              {isAdmin && !isDraftTab && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    handleCheckStockAdmin();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
                >
                  <Boxes className="w-4 h-4 text-amber-600" />
                  Cek Stok Semua Aktif
                </button>
              )}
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
        <div className="px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
          Tabel Supabase B belum aktif — data sementara tersimpan aman di cadangan. Jalankan{' '}
          <code className="font-mono font-bold">tools/sql/internal_request_supabase_b.sql</code> di SQL Editor Supabase B untuk performa optimal.
        </div>
      )}

      {/* Strip Notifikasi 2-Arah (Admin & Marketing) */}
      {(counts.on_hold_count > 0 || (isAdmin && (counts.pending_changes > 0 || counts.pending_returns > 0))) && (
        <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/25 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          {counts.on_hold_count > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('sedang_diproses')}
              className="font-semibold text-orange-800 dark:text-orange-200 underline inline-flex items-center gap-1 cursor-pointer"
            >
              <MessageSquareWarning className="w-3.5 h-3.5" />
              {counts.on_hold_count} paket perlu ganti produk/size (info stok kosong)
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
              {counts.pending_returns} Notif Barang Akan Diretur / Kembali
            </button>
          )}
        </div>
      )}

      {/* Status Sub-Tabs — Seragam dengan alur Pesanan WMS (`Draft`, `Semua`, `Siap Diproses`, `Sedang Diproses`, `Dalam Pengiriman`, `Selesai`, `Retur / Kembali`, `Batal`) */}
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
          { id: 'dalam_pengiriman', label: 'Dalam Pengiriman', shortLabel: 'Dikirim', icon: Truck, badge: counts.dalam_pengiriman || null },
          { id: 'selesai', label: 'Selesai', shortLabel: 'Selesai', icon: CheckCircle2, badge: counts.selesai || null },
          { id: 'return_flagged', label: 'Retur / Kembali', shortLabel: 'Retur', icon: RotateCcw, badge: counts.return_flagged || null },
          { id: 'cancelled', label: 'Batal', shortLabel: 'Batal', icon: Ban, badge: counts.cancelled || null },
        ]}
      />

      {/* Info ringkas tab Draft */}
      {isDraftTab && (
        <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span>
            Data di tab <strong>Draft</strong> belum masuk ke antrean Warehouse. Centang penerima untuk <strong>Terapkan Produk</strong> massal, lalu klik <strong>Kirim ke Warehouse</strong> (bisa sebagian penerima yang sudah fix dulu).
          </span>
        </div>
      )}

      {/* Toolbar Search + Category + Grouping + View Mode */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari no. paket, penerima, @sosmed, SKU, resi, SJ..."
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

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | InternalRequestCategory)}
          className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
        >
          <option value="all">Semua Kategori</option>
          {INTERNAL_REQUEST_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>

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

      {/* Draft Batch Toolbar (Marketing & Admin) */}
      {isDraftTab && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30">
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
              onClick={handleSubmitSelectedDrafts}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Kirim ke Warehouse ({selectedReadyDrafts.length})
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={handleDeleteSelectedDrafts}
              className="h-8 px-2.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          </div>
        </div>
      )}

      {/* Admin Batch Toolbar (non-Draft tabs) */}
      {isAdmin && !isDraftTab && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30">
          <span className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
            {selectedIds.size} paket dipilih
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={checkingStock}
              onClick={() => handleCheckStockAdmin(selectedShipments)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {checkingStock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Boxes className="w-3.5 h-3.5 text-amber-600" />}
              Cek Stok
            </button>
            <button
              type="button"
              onClick={() => setShowSjModal(true)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600" />
              Input SJ DealPOS
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => handleBulkStatus('processing', 'Sedang Diproses')}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
            >
              Tandai Proses
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => handleBulkStatus('shipped', 'Dalam Pengiriman')}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
            >
              Tandai Dikirim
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
      {loading && shipments.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center text-slate-500 gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <p className="text-xs">Memuat data Internal Request...</p>
        </div>
      ) : filteredShipments.length === 0 ? (
        <div className="py-14 px-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center space-y-2">
          <Package className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-white">
            {isDraftTab ? 'Belum ada Draft permintaan' : 'Belum ada pesanan pada tab ini'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isDraftTab
              ? 'Klik Buat Permintaan untuk menambahkan penerima secara manual atau mengimpor file Excel sebagai Draft.'
              : 'Permintaan yang sudah dikirim dari Draft ke Warehouse akan tampil di sini.'}
          </p>
        </div>
      ) : groupMode === 'campaign' ? (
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
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIds(new Set(list.map((x) => x.id)));
                          setShowSjModal(true);
                        }}
                        className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                      >
                        Input SJ Batch
                      </button>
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
                            {s.courier_name} {s.tracking_no ? `· ${s.tracking_no}` : ''} · {s.items.reduce((a, b) => a + b.qty, 0)} pcs
                          </p>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.badgeClass}`}>
                          {s.wms_status === 'draft' && s.items.length === 0 ? 'Belum Pilih Produk' : st.shortLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'table' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
              <tr>
                {showCheckboxes && (
                  <th className="w-9 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredShipments.length > 0 &&
                        filteredShipments.every((s) => selectedIds.has(s.id))
                      }
                      onChange={toggleSelectAllFiltered}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                  </th>
                )}
                <th className="px-3 py-2.5 text-left font-semibold">No. Paket / Induk</th>
                <th className="px-3 py-2.5 text-left font-semibold">Kategori</th>
                <th className="px-3 py-2.5 text-left font-semibold">Penerima & Alamat</th>
                <th className="px-3 py-2.5 text-left font-semibold">Isi Paket</th>
                {isAdmin && !isDraftTab && <th className="px-3 py-2.5 text-left font-semibold">Stok WH</th>}
                <th className="px-3 py-2.5 text-left font-semibold">Kurir / Resi</th>
                {!isDraftTab && <th className="px-3 py-2.5 text-left font-semibold">SJ DealPOS</th>}
                <th className="px-3 py-2.5 text-left font-semibold">Status</th>
                <th className="px-3 py-2.5 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredShipments.map((s) => {
                const st = INTERNAL_REQUEST_STATUS_META[s.wms_status] || INTERNAL_REQUEST_STATUS_META.ready;
                const cat = categoryMap.get(s.category);
                const hdr = requestByIdMap.get(s.request_id);
                const deadlineBadge = getDeadlineBadge(hdr?.target_ship_date, s.wms_status);
                const sjList = Array.from(
                  new Set((s.items || []).map((it) => it.no_sj_dealpos).filter(Boolean))
                );
                const hasCatalog = (s.items || []).some((it) => it.item_type === 'catalog');
                return (
                  <tr
                    key={s.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 align-top"
                  >
                    {showCheckboxes && (
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(s.id)}
                          onChange={() => toggleSelect(s.id)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                      </td>
                    )}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetailShipment(s)}
                        className="font-mono font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {s.shipment_no}
                      </button>
                      <div className="font-mono text-[10px] text-slate-500">{s.request_no}</div>
                      {hdr?.title && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 max-w-[160px] truncate">
                          {hdr.title}
                        </div>
                      )}
                      {deadlineBadge && (
                        <span className={`mt-1 inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${deadlineBadge.className}`}>
                          {deadlineBadge.label}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {cat && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cat.badgeClass}`}>
                          {cat.shortLabel}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 max-w-[220px]">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {s.recipient_name}
                        {s.social_handle && (
                          <span className="ml-1 font-normal text-slate-500">{s.social_handle}</span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">{s.recipient_phone || '-'}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-2">{s.recipient_address || '-'}</div>
                      {s.package_notes && (
                        <div className="mt-0.5 text-[10px] text-pink-700 dark:text-pink-300 line-clamp-1">
                          Catatan: {s.package_notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 max-w-[220px]">
                      {(s.items || []).length === 0 ? (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 text-[10px] font-bold">
                          Belum Pilih Produk
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          {(s.items || []).slice(0, 3).map((it) => (
                            <div key={it.id} className="text-[11px] truncate">
                              <span className="font-mono font-bold">{it.qty}x</span>{' '}
                              {it.item_type === 'catalog' ? (
                                <span>{it.nama_produk} {it.size && it.size !== '-' ? `(${it.size})` : ''}</span>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-300">{it.nama_produk}</span>
                              )}
                            </div>
                          ))}
                          {(s.items || []).length > 3 && (
                            <div className="text-[10px] text-slate-400">
                              +{(s.items || []).length - 3} item lain
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    {isAdmin && !isDraftTab && <td className="px-3 py-2.5">{renderStockSummaryCell(s)}</td>}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{s.courier_name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {s.tracking_no || (isDraftTab ? '-' : 'Belum ada resi')}
                      </div>
                    </td>
                    {!isDraftTab && (
                      <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">
                        {sjList.length > 0 ? (
                          sjList.join(', ')
                        ) : hasCatalog ? (
                          <span className="text-amber-600 dark:text-amber-400 font-sans text-[10px] font-bold">
                            Belum diisi
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2.5 whitespace-nowrap space-y-1">
                      <div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.badgeClass}`}>
                          {s.wms_status === 'draft'
                            ? s.items.length > 0
                              ? 'Siap Kirim'
                              : 'Belum Lengkap'
                            : st.label}
                        </span>
                      </div>
                      {s.pending_change_request?.status === 'pending' && (
                        <div className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-bold inline-block">
                          Ada Revisi
                        </div>
                      )}
                      {s.return_notice?.flagged && (
                        <div className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 text-[10px] font-bold inline-block">
                          {s.return_notice.status === 'received' ? 'Retur Diterima' : 'Notif Retur'}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetailShipment(s)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {s.wms_status === 'draft' ? 'Lengkapi' : 'Detail'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Card View (Native Mobile Feel) */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {filteredShipments.map((s) => {
            const st = INTERNAL_REQUEST_STATUS_META[s.wms_status] || INTERNAL_REQUEST_STATUS_META.ready;
            const cat = categoryMap.get(s.category);
            const hdr = requestByIdMap.get(s.request_id);
            const deadlineBadge = getDeadlineBadge(hdr?.target_ship_date, s.wms_status);
            return (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {showCheckboxes && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(s.id)}
                          onChange={() => toggleSelect(s.id)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                      )}
                      <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        {s.shipment_no}
                      </span>
                      {cat && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${cat.badgeClass}`}>
                          {cat.shortLabel}
                        </span>
                      )}
                      {deadlineBadge && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${deadlineBadge.className}`}>
                          {deadlineBadge.label}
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
                    {s.wms_status === 'draft' && s.items.length === 0 ? 'Kosong' : st.shortLabel}
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {s.recipient_address || 'Alamat belum diisi'}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-300">
                    {s.courier_name} · <strong>{s.items.reduce((a, b) => a + b.qty, 0)} pcs</strong>
                  </span>
                  {isAdmin && !isDraftTab && renderStockSummaryCell(s)}
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setDetailShipment(s)}
                    className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {s.wms_status === 'draft' ? 'Lengkapi Draft' : 'Lihat Detail'}
                  </button>
                  {['shipped', 'delivered', 'ready_pickup'].includes(s.wms_status) && (
                    <button
                      type="button"
                      onClick={() => setReturnShipment(s)}
                      className="h-10 px-3 rounded-xl border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retur
                    </button>
                  )}
                </div>
              </div>
            );
          })}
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
          loadData(false);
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
          loadData(false);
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
          loadData(false);
        }}
        onShowToast={onShowToast}
      />

      <InternalRequestSjDealposModal
        isOpen={showSjModal}
        onClose={() => setShowSjModal(false)}
        shipments={selectedShipments}
        session={session}
        onUpdated={(msg) => {
          onShowToast(msg, 'success');
          setSelectedIds(new Set());
          loadData(false);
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
          loadData(false);
        }}
        onShowToast={onShowToast}
      />
    </div>
  );
});
