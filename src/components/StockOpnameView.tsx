import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { PageInfoButton } from './common/PageInfoButton';
import {
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  Check,
  CheckSquare,
  Square,
  ClipboardList, Info,
  ShieldCheck,
  XCircle,
  Download,
  Boxes,
  Lock,
  X,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';
import { StockOpnameQueueItem, ProductItem, UserSession } from '../types';
import {
  fetchStockOpnameQueue,
  invalidateStockOpnameQueueCache,
  approveStockOpnameQueueItems,
  rejectStockOpnameQueueItems,
  undoStockOpnameQueueItems,
  deleteStockOpnameQueueItems,
  resyncStockOpnameQueueItems,
  syncPendingStockOpnameFromLogProduk,
  recalculatePendingStockOpnameQueue,
  getAreaFromLokasi,
  getSupabaseClient,
} from '../services/supabase';
import { ImportSoCsvModal } from './ImportSoCsvModal';
import { hasPermission, isSuperadmin } from '../services/permissions';
import { partialSearchMatch, cleanProductName, resolveProductName, resolveProductDisplaySize } from '../utils/sortUtils';
import { buildProductLookupMap } from '../utils/productLookup';
import { showGlobalLoading, hideGlobalLoading } from '../utils/globalLoading';
import { getUserPersonName, formatOperatorWithPersonName } from '../utils/userResolver';

import { globalRealtimeStore } from '../services/store';

interface StockOpnameViewProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onRefreshCatalog?: () => Promise<void> | void;
}

export const StockOpnameView: React.FC<StockOpnameViewProps> = React.memo(({
  session,
  productCatalog = [],
  onNotify,
  onRefreshCatalog,
}) => {
  const [soQueue, setSoQueue] = useState<StockOpnameQueueItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [diffFilter, setDiffFilter] = useState<'ALL' | 'DIFF' | 'PLUS' | 'MINUS' | 'ZERO'>('ALL');
  const [selectedSoIds, setSelectedSoIds] = useState<string[]>([]);
  const [displayLimit, setDisplayLimit] = useState(30);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);

  const catalogMap = useMemo(() => {
    const map = new Map<string, ProductItem>();
    for (const p of productCatalog || []) {
      if (p && p.k) {
        map.set(p.k.toUpperCase().trim(), p);
      }
    }
    return map;
  }, [productCatalog]);

  // In-app confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    isDanger?: boolean;
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  const canApproveSo = hasPermission(session, 'tab_ops_mutasi_so');
  const canExportData = hasPermission(session, 'action_export_data');
  const userIsSuperadmin = isSuperadmin(session);
  const currentOperator = session?.username || 'Operator';

  const dedupQueueList = (data: StockOpnameQueueItem[]) => {
    const map = new Map<string, StockOpnameQueueItem>();
    for (const item of data) {
      const inv = (item.invoice || item.sesi_id || '').trim();
      const sku = (item.sku || '').trim().toUpperCase();
      const lok = (item.lokasi || '').trim().toUpperCase();
      const key = `${inv}__${sku}__${lok}`;
      if (!map.has(key)) {
        map.set(key, item);
      } else {
        const existing = map.get(key)!;
        if (existing.status === 'PENDING' && item.status !== 'PENDING') {
          map.set(key, item);
        }
      }
    }
    return Array.from(map.values());
  };

  const statusFilterRef = React.useRef<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>(statusFilter);
  statusFilterRef.current = statusFilter;

  const loadSoData = async (
    argOrStatus?: boolean | 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL' | React.MouseEvent,
    forceRefresh = false
  ) => {
    const targetStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL' =
      argOrStatus === 'PENDING' || argOrStatus === 'APPROVED' || argOrStatus === 'REJECTED' || argOrStatus === 'ALL'
        ? argOrStatus
        : statusFilterRef.current;
    const isExplicitRefresh = forceRefresh || (argOrStatus !== undefined && typeof argOrStatus === 'object');

    // 1. Instant Cache Load: Render immediately if cached data exists (0ms response)
    if (typeof window !== 'undefined' && window.localStorage && soQueue.length === 0) {
      try {
        const cached =
          localStorage.getItem(`wms_so_queue_cache_${targetStatus}`) ||
          localStorage.getItem('wms_so_queue_cache_ALL') ||
          localStorage.getItem('so_queue_cache_ALL');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setSoQueue(dedupQueueList(parsed));
          }
        }
      } catch {}
    }

    setIsLoading(soQueue.length === 0 || isExplicitRefresh);
    setFetchError(null);
    try {
      if (isExplicitRefresh) {
        invalidateStockOpnameQueueCache();
      }
      // Fetch ONLY the active status tab (PENDING = tiny <50 KB; history tabs = 500 latest rows instead of 17,000+ rows / 8.6 MB!)
      const defaultLimit = targetStatus === 'PENDING' ? 5000 : 500;
      const data = await fetchStockOpnameQueue(targetStatus, defaultLimit, {
        forceRefresh: isExplicitRefresh,
        skipAutoSync: targetStatus === 'APPROVED' || targetStatus === 'REJECTED',
      });
      if (data && Array.isArray(data)) {
        setSoQueue(dedupQueueList(data));
      }
      setSelectedSoIds([]);
    } catch (e: any) {
      console.warn('Notice loading SO data:', e);
      // Only show blocking error if we don't have any data rendered
      if (soQueue.length === 0) {
        setFetchError(e.message || 'Gagal memuat antrean Stock Opname dari Database');
      }
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Force full reload: reset cache & pull active tab fresh (up to 1500 rows for history tabs, all for PENDING).
   */
  const forceReloadSoData = async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      invalidateStockOpnameQueueCache();
      await syncPendingStockOpnameFromLogProduk(7, { force: true }).catch(() => {});
      const targetStatus = statusFilterRef.current;
      const reloadLimit = targetStatus === 'PENDING' ? 5000 : 1500;
      const data = await fetchStockOpnameQueue(targetStatus, reloadLimit, {
        forceRefresh: true,
        skipAutoSync: true,
      });
      const unique = dedupQueueList(data);
      setSoQueue(unique);
      setSelectedSoIds([]);
      if (onNotify) onNotify(`Muat ulang selesai — ${unique.length} baris (${targetStatus}) dimuat.`, 'success');
    } catch (e: any) {
      console.error('Error force reloading SO data:', e);
      setFetchError(e.message || 'Gagal memuat ulang penuh');
      if (onNotify) onNotify('Gagal muat ulang penuh.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // Lazy-fetch whenever user switches status tab (PENDING vs APPROVED vs REJECTED vs ALL)
  useEffect(() => {
    void loadSoData(statusFilter, false);
  }, [statusFilter]);

  useEffect(() => {
    let realtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleDebouncedRefresh = () => {
      if (realtimeDebounceTimer) clearTimeout(realtimeDebounceTimer);
      realtimeDebounceTimer = setTimeout(() => {
        invalidateStockOpnameQueueCache();
        const st = statusFilterRef.current;
        fetchStockOpnameQueue(st, st === 'PENDING' ? 5000 : 500, {
          forceRefresh: true,
          skipAutoSync: true,
        })
          .then((freshData) => {
            if (freshData && Array.isArray(freshData)) {
              setSoQueue(dedupQueueList(freshData));
            }
          })
          .catch(() => {});
      }, 1500);
    };

    // Debounced realtime subscription (prevents 30x batch-approve storm = 250 MB egress!)
    const unsubQueue = globalRealtimeStore.subscribe('stock_opname_queue', () => {
      scheduleDebouncedRefresh();
    });

    const unsubLog = globalRealtimeStore.subscribe('log_produk', (payload) => {
      const newRow = payload?.new as any;
      if (newRow && newRow.type === 'SO') {
        if (realtimeDebounceTimer) clearTimeout(realtimeDebounceTimer);
        realtimeDebounceTimer = setTimeout(() => {
          syncPendingStockOpnameFromLogProduk(7, { force: true })
            .then((res) => {
              if (res && res.newQueueItemsCount > 0) {
                invalidateStockOpnameQueueCache();
                const st = statusFilterRef.current;
                fetchStockOpnameQueue(st, st === 'PENDING' ? 5000 : 500, {
                  forceRefresh: true,
                  skipAutoSync: true,
                })
                  .then((freshData) => {
                    if (freshData && Array.isArray(freshData)) {
                      setSoQueue(dedupQueueList(freshData));
                    }
                  })
                  .catch(() => {});
              }
            })
            .catch(() => {});
        }, 1800);
      }
    });

    return () => {
      if (realtimeDebounceTimer) clearTimeout(realtimeDebounceTimer);
      unsubQueue();
      unsubLog();
    };
  }, []);

  // Filtered SO queue
  const filteredQueue = useMemo(() => {
    return soQueue.filter((item) => {
      // Status Filter
      if (statusFilter !== 'ALL') {
        const itemStatus = (item.status || 'PENDING').toUpperCase();
        if (itemStatus !== statusFilter) return false;
      }

      // Diff Filter
      const selisih = Number(item.selisih) || 0;
      if (diffFilter === 'DIFF' && selisih === 0) return false;
      if (diffFilter === 'PLUS' && selisih <= 0) return false;
      if (diffFilter === 'MINUS' && selisih >= 0) return false;
      if (diffFilter === 'ZERO' && selisih !== 0) return false;

      // Search (Multi-keyword partial matching across all fields)
      if (deferredSearch.trim()) {
        return partialSearchMatch(
          deferredSearch,
          item.sku,
          item.nama_produk,
          item.size,
          item.lokasi,
          item.invoice,
          item.operator,
          item.sesi_id,
          item.status
        );
      }

      return true;
    });
  }, [soQueue, statusFilter, diffFilter, deferredSearch]);

  // Multi-selection handlers
  const handleToggleSelectAll = () => {
    const visibleIds = filteredQueue.map((item) => item.id).filter(Boolean) as string[];
    if (selectedSoIds.length === visibleIds.length && visibleIds.length > 0) {
      setSelectedSoIds([]);
    } else {
      setSelectedSoIds(visibleIds);
    }
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedSoIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // Batch Approve
  const handleApproveSelected = () => {
    if (selectedSoIds.length === 0) return;
    const itemsToApprove = soQueue.filter((it) => it.id && selectedSoIds.includes(it.id));
    if (!itemsToApprove.length) return;

    setConfirmModal({
      title: 'Konfirmasi Approve Stock Opname',
      message: `Approve penyesuaian untuk ${itemsToApprove.length} item SO terpilih? Penyesuaian stok akan otomatis dicatat ke Log Produk.`,
      confirmLabel: `Approve (${itemsToApprove.length})`,
      isDanger: false,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsActionLoading(true);
        showGlobalLoading('Memproses Approve...');
        try {
          const res = await approveStockOpnameQueueItems(itemsToApprove, currentOperator);
          if (res.success) {
            if (onNotify) onNotify(`Berhasil Approve ${res.count} item SO & mencatat log adjustment!`, 'success');
            await loadSoData(undefined, true);
          } else {
            if (onNotify) onNotify(`Gagal approve: ${res.error}`, 'error');
            await loadSoData(undefined, true);
          }
        } catch (e: any) {
          if (onNotify) onNotify(`Terjadi kesalahan: ${e.message}`, 'error');
          await loadSoData(undefined, true);
        } finally {
          setIsActionLoading(false);
          hideGlobalLoading();
        }
      },
    });
  };

  // Batch Undo
  const handleUndoSelected = () => {
    const itemsToUndo = soQueue.filter((it) => it.id && selectedSoIds.includes(it.id) && it.status === 'APPROVED');
    if (!itemsToUndo.length) {
      if (onNotify) onNotify('Pilih setidaknya 1 item berstatus APPROVED untuk di-undo.', 'error');
      return;
    }

    setConfirmModal({
      title: 'Konfirmasi Batal Approve (Undo)',
      message: `Batal approve (Undo) untuk ${itemsToUndo.length} item SO terpilih? Status akan kembali PENDING dan log mutasi (ADJ_IN/OUT) terkait akan dihapus permanen.`,
      confirmLabel: `Undo (${itemsToUndo.length})`,
      isDanger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsActionLoading(true);
        showGlobalLoading('Memproses Undo...');
        try {
          const res = await undoStockOpnameQueueItems(itemsToUndo);
          if (res.success) {
            if (onNotify) onNotify(`Berhasil Undo ${res.count} item SO.`, 'success');
            await loadSoData(undefined, true);
          } else {
            if (onNotify) onNotify(`Gagal undo: ${res.error}`, 'error');
          }
        } catch (e: any) {
          if (onNotify) onNotify(e.message, 'error');
        } finally {
          setIsActionLoading(false);
          hideGlobalLoading();
        }
      },
    });
  };

  // Batch Reject
  const handleRejectSelected = () => {
    if (selectedSoIds.length === 0) return;
    const itemsToReject = soQueue.filter((it) => it.id && selectedSoIds.includes(it.id));
    if (!itemsToReject.length) return;

    setConfirmModal({
      title: 'Konfirmasi Reject Stock Opname',
      message: `Tolak (Reject) ${itemsToReject.length} item SO terpilih? Status antrean akan diubah menjadi REJECTED tanpa memotong stok.`,
      confirmLabel: `Reject (${itemsToReject.length})`,
      isDanger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsActionLoading(true);
        showGlobalLoading('Memproses Reject...');
        try {
          const res = await rejectStockOpnameQueueItems(itemsToReject, currentOperator);
          if (res.success) {
            if (onNotify) onNotify(`Berhasil me-Reject ${res.count} item SO.`, 'info');
            await loadSoData();
          } else {
            if (onNotify) onNotify(`Gagal reject: ${res.error}`, 'error');
            await loadSoData();
          }
        } catch (e: any) {
          if (onNotify) onNotify(`Terjadi kesalahan: ${e.message}`, 'error');
          await loadSoData();
        } finally {
          setIsActionLoading(false);
          hideGlobalLoading();
        }
      },
    });
  };

  // Batch Delete
  const handleDeleteSelected = () => {
    if (selectedSoIds.length === 0) return;
    const count = selectedSoIds.length;
    const targetIds = [...selectedSoIds];

    setConfirmModal({
      title: 'Hapus Antrean Stock Opname',
      message: `Hapus permanen ${count} baris riwayat SO terpilih dari database Supabase?`,
      confirmLabel: `Hapus (${count})`,
      isDanger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsActionLoading(true);
        showGlobalLoading('Menghapus data...');

        // Simpan state lama untuk revert jika gagal
        const previousQueue = [...soQueue];

        // Optimistic UI update
        setSoQueue((prev) => prev.filter((it) => !it.id || !targetIds.includes(it.id)));
        setSelectedSoIds([]);

        try {
          const res = await deleteStockOpnameQueueItems(targetIds);
          if (res.success) {
            if (onNotify) onNotify(`Berhasil menghapus ${res.count} item dari antrean SO.`, 'info');
          } else {
            if (onNotify) onNotify(`Gagal menghapus: ${res.error}`, 'error');
            // Revert on failure
            setSoQueue(previousQueue);
          }
        } catch (e: any) {
          if (onNotify) onNotify(`Terjadi kesalahan: ${e.message}`, 'error');
          // Revert on failure
          setSoQueue(previousQueue);
        } finally {
          setIsActionLoading(false);
          hideGlobalLoading();
        }
      },
    });
  };

  // Single Item Actions
  const handleSingleApprove = async (item: StockOpnameQueueItem) => {
    if (!canApproveSo) return;
    setIsActionLoading(true);
    showGlobalLoading('Memproses Approve...');
    try {
      const res = await approveStockOpnameQueueItems([item], currentOperator);
      if (res.success) {
        if (onNotify) onNotify(`Approve SO ${item.sku} sukses.`, 'success');
        await loadSoData();
      } else {
        if (onNotify) onNotify(`Gagal: ${res.error}`, 'error');
      }
    } catch (e: any) {
      if (onNotify) onNotify(e.message, 'error');
    } finally {
      setIsActionLoading(false);
      hideGlobalLoading();
    }
  };

  const handleSingleReject = async (item: StockOpnameQueueItem) => {
    if (!canApproveSo) return;
    setIsActionLoading(true);
    showGlobalLoading('Memproses Reject...');
    try {
      const res = await rejectStockOpnameQueueItems([item], currentOperator);
      if (res.success) {
        if (onNotify) onNotify(`Item SO ${item.sku} ditolak.`, 'info');
        await loadSoData();
      } else {
        if (onNotify) onNotify(`Gagal: ${res.error}`, 'error');
      }
    } catch (e: any) {
      if (onNotify) onNotify(e.message, 'error');
    } finally {
      setIsActionLoading(false);
      hideGlobalLoading();
    }
  };

  const handleSingleUndo = async (item: StockOpnameQueueItem) => {
    if (!canApproveSo) return;
    if (item.status !== 'APPROVED') return;
    
    setConfirmModal({
      title: 'Konfirmasi Batal Approve (Undo)',
      message: `Batal approve (Undo) untuk SKU ${item.sku}? Status akan kembali PENDING dan log mutasi ADJ_IN/OUT akan dihapus.`,
      confirmLabel: 'Undo Approve',
      isDanger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsActionLoading(true);
        showGlobalLoading('Memproses Undo...');
        try {
          const res = await undoStockOpnameQueueItems([item]);
          if (res.success) {
            if (onNotify) onNotify(`Undo SO ${item.sku} sukses.`, 'success');
            await loadSoData();
          } else {
            if (onNotify) onNotify(`Gagal: ${res.error}`, 'error');
          }
        } catch (e: any) {
          if (onNotify) onNotify(e.message, 'error');
        } finally {
          setIsActionLoading(false);
          hideGlobalLoading();
        }
      }
    });
  };

  const handleSingleDelete = (id: string, skuName?: string) => {
    setConfirmModal({
      title: 'Hapus Baris Stock Opname',
      message: `Hapus baris SO ${skuName ? `"${skuName}"` : ''} secara permanen dari database Supabase?`,
      confirmLabel: 'Hapus',
      isDanger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsActionLoading(true);
        showGlobalLoading('Menghapus...');

        // Simpan state lama untuk revert jika gagal
        const previousQueue = [...soQueue];

        // Optimistic UI update
        setSoQueue((prev) => prev.filter((it) => it.id !== id));
        setSelectedSoIds((prev) => prev.filter((item) => item !== id));

        try {
          const res = await deleteStockOpnameQueueItems([id]);
          if (res.success) {
            if (onNotify) onNotify('Item SO berhasil dihapus.', 'info');
          } else {
            if (onNotify) onNotify(`Gagal menghapus: ${res.error}`, 'error');
            setSoQueue(previousQueue);
          }
        } catch (e: any) {
          if (onNotify) onNotify(e.message, 'error');
          setSoQueue(previousQueue);
        } finally {
          setIsActionLoading(false);
          hideGlobalLoading();
        }
      },
    });
  };

  // Sinkronkan ulang stok sistem secara realtime dari Supabase stok_real_fisik
  const handleResyncStock = async () => {
    setIsActionLoading(true);
    showGlobalLoading('Menyinkronkan scan SO baru dan stok sistem...');
    try {
      // 1. Rekonsiliasi scan SO baru dari log_produk ke stock_opname_queue
      const syncResult = await syncPendingStockOpnameFromLogProduk(7, { force: true });

      // 2. Sinkronkan ulang perhitungan sisa stok fisik untuk antrean PENDING
      const res = await resyncStockOpnameQueueItems(selectedSoIds.length > 0 ? selectedSoIds : undefined);
      if (res.success) {
        if (onNotify) {
          const newMsg = syncResult.newQueueItemsCount > 0 ? ` (${syncResult.newQueueItemsCount} item baru masuk antrean)` : '';
          onNotify(
            `Sinkronisasi berhasil! ${res.updatedCount} item diperbarui, ${res.matchingCount} sesuai${newMsg}.`,
            'success'
          );
        }
        await loadSoData(undefined, true);
      } else {
        if (onNotify) onNotify(`Gagal sinkronisasi: ${res.error}`, 'error');
      }
    } catch (e: any) {
      if (onNotify) onNotify(e.message || 'Gagal sinkronisasi stok', 'error');
    } finally {
      setIsActionLoading(false);
      hideGlobalLoading();
    }
  };

  // Kalkulasi ulang antrean SO PENDING dengan standar rekonsiliasi rak (0-scan rule)
  const handleRecalculatePendingSo = () => {
    setConfirmModal({
      title: 'Kalkulasi Ulang Antrean SO (Standar Rekonsiliasi Rak)',
      message:
        'Kalkulasi ulang seluruh sesi SO berstatus PENDING dengan aturan Rekonsiliasi Rak Lengkap?\n\nSemua SKU yang ada di database pada lokasi tersebut namun TIDAK di-scan operator otomatis dihitung sebagai Scan Fisik = 0 (ADJ_OUT saat diapprove).',
      confirmLabel: 'Kalkulasi Ulang',
      isDanger: false,
      onConfirm: async () => {
        setConfirmModal(null);
        setIsActionLoading(true);
        showGlobalLoading('Mengalkulasi ulang antrean SO sesuai standar rak...');
        try {
          const res = await recalculatePendingStockOpnameQueue();
          if (res.success) {
            if (onNotify) {
              onNotify(
                `Kalkulasi ulang selesai! ${res.deletedCount} antrean lama diperbarui, ${res.insertedCount} item baru direkonsiliasi.`,
                'success'
              );
            }
            await loadSoData(undefined, true);
          } else {
            if (onNotify) onNotify(`Gagal kalkulasi ulang: ${res.error}`, 'error');
          }
        } catch (e: any) {
          if (onNotify) onNotify(e.message || 'Gagal kalkulasi ulang', 'error');
        } finally {
          setIsActionLoading(false);
          hideGlobalLoading();
        }
      },
    });
  };

  // Export CSV
  const handleExportCSV = () => {
    if (!filteredQueue.length) {
      if (onNotify) onNotify('Tidak ada data SO untuk diekspor.', 'warning');
      return;
    }

    const headers = [
      'ID',
      'Tanggal',
      'Invoice',
      'Sesi ID',
      'SKU',
      'Nama Produk',
      'Size',
      'Lokasi',
      'Area',
      'Qty Sistem',
      'Qty Fisik',
      'Selisih',
      'Status',
      'Operator',
      'Approved By',
      'Alasan',
    ];

    const catalogMap = buildProductLookupMap(productCatalog);
    const rows = filteredQueue.map((it) => [
      it.id || '',
      it.tanggal || '',
      `"${(it.invoice || '').replace(/"/g, '""')}"`,
      `"${(it.sesi_id || '').replace(/"/g, '""')}"`,
      `"${(it.sku || '').replace(/"/g, '""')}"`,
      `"${((catalogMap.get(String(it.sku || '').trim().toUpperCase())?.p || it.nama_produk) || '').replace(/"/g, '""')}"`,
      `"${(it.size || '').replace(/"/g, '""')}"`,
      `"${(it.lokasi || '').replace(/"/g, '""')}"`,
      `"${(it.area || '').replace(/"/g, '""')}"`,
      it.qty_sistem || 0,
      it.qty_fisik || 0,
      it.selisih || 0,
      it.status || 'PENDING',
      `"${(it.operator || '').replace(/"/g, '""')}"`,
      `"${(it.approved_by || '').replace(/"/g, '""')}"`,
      `"${(it.alasan || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Stock_Opname_Queue_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (onNotify) onNotify(`Berhasil mengekspor ${filteredQueue.length} baris Stock Opname.`, 'success');
  };

  const pendingCount = useMemo(() => {
    return soQueue.filter((it) => (it.status || 'PENDING') === 'PENDING').length;
  }, [soQueue]);

  if (!userIsSuperadmin) {
    return (
      <div className="p-8 text-center bg-white dark:bg-[#09090B] rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg mx-auto my-6 space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
          Akses Khusus Superadmin
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Menu Stock Opname (SO) dan penyesuaian stok fisik berada di dalam Pengaturan Sistem dan hanya dapat dilihat serta dieksekusi oleh Superadmin.
        </p>
      </div>
    );
  }

  return (
    <div id="stockOpnameViewContainer" className="space-y-2 w-full max-w-full pb-12">
      {/* Top Header Card */}
      <div className="bg-white dark:bg-[#09090B] border border-slate-200 dark:border-slate-800 rounded-2xl p-2 sm:p-3 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0 shadow-xs">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                <span>Stock Opname (SO)</span>
                <PageInfoButton title="Info Stock Opname">
                  <p>
                    Audit fisik vs sistem WMS, otorisasi persetujuan penyesuaian stok, dan log riwayat SO.
                  </p>
                </PageInfoButton>
                {pendingCount > 0 && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 animate-pulse">
                    {pendingCount} Menunggu Approval
                  </span>
                )}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <button
              id="btnRefreshSoQueue"
              type="button"
              disabled={isLoading}
              onClick={loadSoData}
              className="px-3.5 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Antrean</span>
            </button>

            <button
              id="btnForceReloadSoQueue"
              type="button"
              disabled={isLoading}
              onClick={forceReloadSoData}
              className="px-3.5 py-2 text-xs font-bold bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/40 dark:hover:bg-amber-800/60 text-amber-700 dark:text-amber-300 rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
              title="Muat ulang SEMUA data dari awal (reset cache lokal)"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden xs:inline">Muat Ulang Penuh</span>
            </button>

            <button
              id="btnRecalculateSoPending"
              type="button"
              disabled={isLoading || isActionLoading}
              onClick={handleRecalculatePendingSo}
              className="px-3.5 py-2 text-xs font-bold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
              title="Kalkulasi ulang antrean PENDING dengan standar rekonsiliasi rak lengkap (0-scan rule)"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Kalkulasi Ulang SO</span>
            </button>

            <button
              id="btnResyncSoStock"
              type="button"
              disabled={isLoading || isActionLoading}
              onClick={handleResyncStock}
              className="px-3.5 py-2 text-xs font-bold bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:hover:bg-sky-900/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
              title="Sinkronkan ulang stok sistem di antrean SO dengan database Supabase secara realtime"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isActionLoading ? 'animate-spin' : ''}`} />
              <span>Sinkron Stok Sistem</span>
            </button>

            <button
              id="btnImportSoCsv"
              type="button"
              onClick={() => setIsCsvModalOpen(true)}
              className="px-3.5 py-2 text-xs font-bold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-xs active:scale-95"
              title="Impor hasil scan fisik Stock Opname dari file CSV / Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Impor CSV SO</span>
            </button>

            {canExportData && (
              <button
                id="btnExportSoCsv"
                type="button"
                onClick={handleExportCSV}
                className="px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-xs active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Ekspor CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter & Batch Actions Toolbar */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
            {/* Search Bar */}
            <div className="lg:col-span-6 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="inputSearchSoQueue"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari SKU, Lokasi, Invoice, Sesi SO..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Status Filter */}
            <div className="lg:col-span-3">
              <select
                id="selectStatusFilterSo"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
              >
                <option value="PENDING">Status: Menunggu (PENDING)</option>
                <option value="APPROVED">Status: Disetujui (APPROVED)</option>
                <option value="REJECTED">Status: Ditolak (REJECTED)</option>
                <option value="ALL">Status: Semua Status</option>
              </select>
            </div>

            {/* Diff Filter */}
            <div className="lg:col-span-3">
              <select
                id="selectDiffFilterSo"
                value={diffFilter}
                onChange={(e) => setDiffFilter(e.target.value as any)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
              >
                <option value="ALL">Semua Selisih</option>
                <option value="DIFF">Hanya Ada Selisih (≠ 0)</option>
                <option value="PLUS">Fisik Lebih Banyak (+)</option>
                <option value="MINUS">Fisik Kurang (-)</option>
                <option value="ZERO">Fisik Sesuai Sistem (0)</option>
              </select>
            </div>
          </div>

          {/* Batch Actions Bar when items selected */}
          {selectedSoIds.length > 0 && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-between flex-wrap gap-2 animate-in fade-in duration-150">
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-emerald-600" />
                <span>{selectedSoIds.length} baris terpilih</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  id="btnBatchApproveSo"
                  type="button"
                  onClick={handleApproveSelected}
                  disabled={isActionLoading}
                  className="px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve Terpilih</span>
                </button>

                <button
                  id="btnBatchRejectSo"
                  type="button"
                  onClick={handleRejectSelected}
                  disabled={isActionLoading}
                  className="px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white rounded-lg transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject Terpilih</span>
                </button>

                <button
                  id="btnBatchUndoSo"
                  type="button"
                  onClick={handleUndoSelected}
                  disabled={isActionLoading}
                  className="px-3 py-1.5 text-xs font-bold bg-slate-600 hover:bg-slate-500 text-white rounded-lg transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Undo Terpilih</span>
                </button>

                <button
                  id="btnBatchDeleteSo"
                  type="button"
                  onClick={handleDeleteSelected}
                  disabled={isActionLoading}
                  className="px-3 py-1.5 text-xs font-bold bg-primary-600 hover:bg-primary-500 text-white rounded-lg transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Terpilih</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white dark:bg-[#09090B] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              Memuat antrean Stock Opname...
            </span>
          </div>
        ) : fetchError ? (
          <div className="py-16 px-3 text-center space-y-3">
            <AlertTriangle className="w-10 h-10 text-primary-500 mx-auto" />
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">Gagal Mengambil Data</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">{fetchError}</p>
            <button
              onClick={loadSoData}
              className="px-2 py-2 text-xs font-bold bg-emerald-600 text-white rounded-xl shadow-md cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : filteredQueue.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <ClipboardList className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
              Tidak Ada Item Stock Opname
            </div>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'ALL' || diffFilter !== 'ALL'
                ? 'Tidak ada antrean SO yang sesuai dengan filter pencarian.'
                : 'Belum ada antrean Stock Opname tercatat.'}
            </p>
          </div>
        ) : (
          <div>
            {/* MOBILE APP LIST (< md) */}
            <div className="block md:hidden">
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {selectedSoIds.length > 0 && selectedSoIds.length === filteredQueue.length ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400" />
                  )}
                  <span>Pilih Semua ({selectedSoIds.length}/{filteredQueue.length})</span>
                </button>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Antrean SO
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredQueue.slice(0, displayLimit).map((item) => {
                  const isSelected = item.id ? selectedSoIds.includes(item.id) : false;
                  const selisih = Number(item.selisih) || 0;
                  const isApproved = item.status === 'APPROVED';
                  const isRejected = item.status === 'REJECTED';
                  const itemCat = catalogMap.get((item.sku || '').toUpperCase().trim());
                  const displayName = resolveProductName(item.sku, item.nama_produk, itemCat);
                  const displaySize = resolveProductDisplaySize(item.sku, item.size, itemCat?.s);

                  return (
                    <div
                      key={`m_${item.id || `${item.invoice}_${item.sku}`}`}
                      className={`px-3.5 py-3 space-y-2.5 ${
                        isSelected ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => item.id && handleToggleSelectOne(item.id)}
                          className="mt-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                                {displayName}
                                {displaySize && displaySize !== 'Default' && (
                                  <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded font-mono text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 leading-none">
                                    {displaySize}
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {item.sku}
                              </div>
                            </div>

                            <div className="shrink-0">
                              {isApproved ? (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Approved
                                </span>
                              ) : isRejected ? (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-primary-500/10 text-primary-600 dark:text-primary-400 border border-primary-500/20 inline-flex items-center gap-1">
                                  <XCircle className="w-3 h-3" />
                                  Rejected
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                  Pending
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{item.lokasi}</span>
                            <span>·</span>
                            <span>{getAreaFromLokasi(item.lokasi, item.area)}</span>
                            <span>·</span>
                            <span className="font-mono">
                              {item.tanggal
                                ? new Date(item.tanggal).toLocaleString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : '-'}
                            </span>
                            {(item.sesi_id || item.invoice) && (
                              <>
                                <span>·</span>
                                <span className="font-mono truncate max-w-[140px]">{item.sesi_id || item.invoice}</span>
                              </>
                            )}
                            {item.operator && (
                              <>
                                <span>·</span>
                                <span className="truncate max-w-[130px]">{formatOperatorWithPersonName(item.operator)}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 3-Metric Strip */}
                      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-center font-mono tabular-nums">
                        <div>
                          <div className="text-[9.5px] font-sans font-bold uppercase text-slate-400">Sistem</div>
                          <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5">{item.qty_sistem || 0}</div>
                        </div>
                        <div className="border-x border-slate-200/80 dark:border-slate-700/70">
                          <div className="text-[9.5px] font-sans font-bold uppercase text-slate-400">Fisik</div>
                          <div className="text-xs font-black text-slate-900 dark:text-white mt-0.5">{item.qty_fisik || 0}</div>
                        </div>
                        <div>
                          <div className="text-[9.5px] font-sans font-bold uppercase text-slate-400">Selisih</div>
                          <div
                            className={`text-xs font-black mt-0.5 ${
                              selisih > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : selisih < 0
                                ? 'text-primary-600 dark:text-primary-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {selisih > 0 ? `+${selisih}` : selisih}
                          </div>
                        </div>
                      </div>

                      {/* Touch Action Bar */}
                      <div className="flex items-center justify-end gap-1.5">
                        {isApproved ? (
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleSingleUndo(item)}
                            className="h-8 px-3 text-xs font-bold text-slate-600 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Undo
                          </button>
                        ) : isRejected ? (
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleSingleApprove(item)}
                            className="h-8 px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isActionLoading}
                              onClick={() => handleSingleApprove(item)}
                              className="h-8 px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={isActionLoading}
                              onClick={() => handleSingleReject(item)}
                              className="h-8 px-3 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={isActionLoading}
                          onClick={() => item.id && handleSingleDelete(item.id, item.sku)}
                          title="Hapus baris SO ini secara permanen"
                          className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-primary-500 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DESKTOP TABLE (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-2 w-10 text-center">
                      <button
                        type="button"
                        onClick={handleToggleSelectAll}
                        className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 cursor-pointer"
                        title="Pilih Semua"
                      >
                        {selectedSoIds.length > 0 && selectedSoIds.length === filteredQueue.length ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                    <th className="py-3 px-2">Tanggal & Sesi</th>
                    <th className="py-3 px-2">SKU & Produk</th>
                    <th className="py-3 px-2">Lokasi Rak</th>
                    <th className="py-3 px-2 text-center">Sistem</th>
                    <th className="py-3 px-2 text-center">Fisik</th>
                    <th className="py-3 px-2 text-center">Selisih</th>
                    <th className="py-3 px-2">Status & Otorisasi</th>
                    <th className="py-3 px-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredQueue.slice(0, displayLimit).map((item) => {
                    const isSelected = item.id ? selectedSoIds.includes(item.id) : false;
                    const selisih = Number(item.selisih) || 0;
                    const isPending = (item.status || 'PENDING') === 'PENDING';
                    const isApproved = item.status === 'APPROVED';
                    const isRejected = item.status === 'REJECTED';

                    return (
                      <tr
                        key={item.id || `${item.invoice}_${item.sku}_${Math.random()}`}
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                          isSelected ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''
                        }`}
                      >
                        {/* Checkbox */}
                        <td className="py-3 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => item.id && handleToggleSelectOne(item.id)}
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        </td>

                        {/* Date & Sesi */}
                        <td className="py-3 px-2 whitespace-nowrap">
                          <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
                            {item.tanggal
                              ? new Date(item.tanggal).toLocaleString('id-ID', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '-'}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-0.5">
                            {item.sesi_id || item.invoice || '-'}
                          </div>
                        </td>

                        {/* SKU & Product */}
                        <td className="py-3 px-2 max-w-xs">
                          {(() => {
                            const itemCat = catalogMap.get((item.sku || '').toUpperCase().trim());
                            const displayName = resolveProductName(item.sku, item.nama_produk, itemCat);
                            const displaySize = resolveProductDisplaySize(item.sku, item.size, itemCat?.s);
                            return (
                              <>
                                <div className="font-bold text-slate-900 dark:text-slate-100 font-mono flex items-center gap-1.5">
                                  {item.sku}
                                  {displaySize && (
                                    <span className="text-[10px] px-1.5 py-0.2 bg-slate-200/70 dark:bg-slate-700 rounded text-slate-700 dark:text-slate-300 font-sans">
                                      {displaySize}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={displayName}>
                                  {displayName}
                                </div>
                              </>
                            );
                          })()}
                        </td>

                        {/* Location */}
                        <td className="py-3 px-2 whitespace-nowrap">
                          <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {item.lokasi}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">
                            {getAreaFromLokasi(item.lokasi, item.area)}
                          </div>
                        </td>

                        {/* Qty Sistem */}
                        <td className="py-3 px-2 text-center font-mono font-bold text-slate-600 dark:text-slate-400">
                          {item.qty_sistem || 0}
                        </td>

                        {/* Qty Fisik */}
                        <td className="py-3 px-2 text-center font-mono font-black text-slate-900 dark:text-slate-100">
                          {item.qty_fisik || 0}
                        </td>

                        {/* Selisih */}
                        <td className="py-3 px-2 text-center whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md font-mono font-black text-xs ${
                              selisih > 0
                                ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : selisih < 0
                                ? 'bg-primary-100 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {selisih > 0 ? `+${selisih}` : selisih}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-3 px-2 whitespace-nowrap">
                          {isApproved ? (
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Approved
                            </span>
                          ) : isRejected ? (
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase bg-primary-500/10 text-primary-600 dark:text-primary-400 border border-primary-500/20 inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" />
                              Rejected
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 inline-flex items-center gap-1">
                              Pending
                            </span>
                          )}
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[130px]" title={formatOperatorWithPersonName(item.operator)}>
                            {formatOperatorWithPersonName(item.operator)}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-2 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {isApproved ? (
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                                  Approved
                                </span>
                                <button
                                  type="button"
                                  disabled={isActionLoading}
                                  onClick={() => handleSingleUndo(item)}
                                  title="Batal Approve (Undo). Hapus log mutasi dan kembali ke PENDING"
                                  className="px-2 py-1 text-xs font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>Undo</span>
                                </button>
                              </div>
                            ) : isRejected ? (
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] font-bold text-primary-600 dark:text-primary-400 bg-primary-500/10 px-2 py-0.5 rounded-md border border-primary-500/20">
                                  Rejected
                                </span>
                                <button
                                  type="button"
                                  disabled={isActionLoading}
                                  onClick={() => handleSingleApprove(item)}
                                  title="Approve penyesuaian ini"
                                  className="px-2 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-lg transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>Approve</span>
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isActionLoading}
                                  onClick={() => handleSingleApprove(item)}
                                  title="Approve penyesuaian SO ini (catat mutasi penyesuaian)"
                                  className="px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1 active:scale-95"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Approve</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isActionLoading}
                                  onClick={() => handleSingleReject(item)}
                                  title="Tolak (Reject) penyesuaian SO ini"
                                  className="px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1 active:scale-95"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Reject</span>
                                </button>
                              </>
                            )}

                            {/* Delete single */}
                            <button
                              type="button"
                              disabled={isActionLoading}
                              onClick={() => item.id && handleSingleDelete(item.id, item.sku)}
                              title="Hapus baris SO ini secara permanen"
                              className="p-1.5 text-slate-400 hover:text-primary-500 hover:bg-primary-500/10 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ml-0.5"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination / Show more */}
            {filteredQueue.length > displayLimit && (
              <div className="p-4 border-t border-slate-100 dark:border-slate-800 text-center">
                <button
                  type="button"
                  onClick={() => setDisplayLimit((prev) => prev + 150)}
                  className="px-2 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Tampilkan Lebih Banyak ({filteredQueue.length - displayLimit} baris lagi)
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmModal && (
        <div
          id="confirmModalSoOverlay"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            id="confirmModalSoBox"
            className="w-full max-w-sm bg-white dark:bg-[#121216] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 space-y-2 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  confirmModal.isDanger
                    ? 'bg-primary-500/10 text-primary-500 border border-primary-500/20'
                    : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                }`}
              >
                {confirmModal.isDanger ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>

              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {confirmModal.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {confirmModal.message}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <button
                type="button"
                disabled={isActionLoading}
                onClick={() => setConfirmModal(null)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>

              <button
                type="button"
                disabled={isActionLoading}
                onClick={confirmModal.onConfirm}
                className={`px-2 py-1.5 text-xs font-bold rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  confirmModal.isDanger
                    ? 'bg-primary-600 hover:bg-primary-500 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {isActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmModal.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Impor CSV / Excel SO */}
      <ImportSoCsvModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        productCatalog={productCatalog}
        operatorName={currentOperator}
        onNotify={onNotify}
        onSuccess={loadSoData}
      />
    </div>
  );
});
