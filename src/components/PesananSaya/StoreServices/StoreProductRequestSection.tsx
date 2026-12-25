import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../../types';
import {
  StoreProductDeliveryOption,
  StoreProductRequestItem,
  StoreProductRequestRecord,
  StoreProductRequestStatus,
  deleteStoreProductRequest,
  doesRecordBelongToStoreSession,
  fetchStoreProductRequests,
  generateStoreServiceTicketNo,
  notifyStoreServiceEvent,
  resolveStoreUsernameHint,
  saveStoreProductRequest,
  sendDirectChatToWarehouse,
} from '../../../services/storeServicesHubService';
import { DEFAULT_OUTLETS, getFullStoreName } from '../../../services/gasManualShipment';
import { getStoreCode } from '../../../utils/transactionGenerator';
import { extractSizeFromSku, rankProductPartialMatches } from '../../../utils/sortUtils';
import { formatRetailProductName, sanitizeLabelVariant } from '../../../utils/csvToolsUtils';
import { getUserPersonName } from '../../../utils/userResolver';

interface StoreProductRequestSectionProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  isStoreUser: boolean;
  userAssignedStore: string;
  userIsAdmin: boolean;
  focusedQuery?: string;
  focusToken?: number;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const STATUS_META: Record<StoreProductRequestStatus, { label: string; toneClass: string }> = {
  submitted: {
    label: 'Baru Diajukan',
    toneClass:
      'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  },
  coordinated: {
    label: 'Stok Dikonfirmasi Aman',
    toneClass:
      'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  scheduled: {
    label: 'Dijadwalkan Kurir Internal',
    toneClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  shipped: {
    label: 'Dikirim ke Store',
    toneClass:
      'bg-sky-50 text-sky-700 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  completed: {
    label: 'Diterima Store',
    toneClass:
      'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
  },
  cancelled: {
    label: 'Stok Sold / Dibatalkan',
    toneClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

export const StoreProductRequestSection: React.FC<StoreProductRequestSectionProps> = ({
  session,
  productCatalog,
  isStoreUser,
  userAssignedStore,
  userIsAdmin,
  focusedQuery,
  focusToken,
  onShowToast,
}) => {
  const isWarehouseSide = !isStoreUser || userIsAdmin;
  const [records, setRecords] = useState<StoreProductRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [chatSendingId, setChatSendingId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Schedule modal for Kurir Internal
  const [scheduleRec, setScheduleRec] = useState<StoreProductRequestRecord | null>(null);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleNote, setScheduleNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmSoldId, setConfirmSoldId] = useState<string | null>(null);

  // Filters
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | StoreProductDeliveryOption>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StoreProductRequestStatus>('all');
  const [searchList, setSearchList] = useState('');
  const deferredSearchList = useDeferredValue(searchList);

  // Form states
  const [selectedStore, setSelectedStore] = useState(
    userAssignedStore || getFullStoreName(session?.store_name || session?.store_code || '') || DEFAULT_OUTLETS[0]?.nama || ''
  );
  const [picStore, setPicStore] = useState(
    session?.name || getUserPersonName(session?.username || '') || ''
  );
  const [deliveryOption, setDeliveryOption] = useState<StoreProductDeliveryOption>('kurir_internal');
  const [instantAck, setInstantAck] = useState(false);
  const [purpose, setPurpose] = useState('Permintaan Customer di Store');
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<StoreProductRequestItem[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const deferredCatalogSearch = useDeferredValue(catalogSearch);

  const loadData = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const { items } = await fetchStoreProductRequests(force);
      setRecords(items);
    } catch {
      onShowToast('Gagal memuat daftar request produk ke Store.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (userAssignedStore) setSelectedStore(userAssignedStore);
  }, [userAssignedStore]);

  useEffect(() => {
    if (focusedQuery && focusedQuery.trim()) {
      setDeliveryFilter('all');
      setStatusFilter('all');
      setSearchList(focusedQuery.trim());
    }
  }, [focusedQuery, focusToken]);

  // Catalog search with local 0-egress WH stock reference
  const catalogMatches = useMemo(() => {
    const q = deferredCatalogSearch.trim();
    if (!q || !showCreateModal) return [];
    const pool = productCatalog
      .map((p) => {
        const sku = String((p as any).sku || p.k || '').trim();
        if (!sku) return null;
        const whStock = Number(p.stok ?? (p as any).qty ?? 0) || 0;
        return {
          sku,
          name: formatRetailProductName(String(p.p || p.n || sku)),
          size: sanitizeLabelVariant(String(p.s || extractSizeFromSku(sku) || '')) || '-',
          category: String(p.category || p.c || '').trim(),
          whStock,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return rankProductPartialMatches(
      q,
      pool,
      (x) => ({ sku: x.sku, name: x.name, size: x.size, category: x.category }),
      30
    );
  }, [deferredCatalogSearch, productCatalog, showCreateModal]);

  const handleAddDraftItem = (m: { sku: string; name: string; size: string; whStock: number }) => {
    setDraftItems((prev) => {
      const idx = prev.findIndex((it) => it.sku.toUpperCase() === m.sku.toUpperCase());
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sku: m.sku,
          nama_produk: m.name,
          size: m.size,
          qty: 1,
          wh_stock_ref: m.whStock,
        },
        ...prev,
      ];
    });
  };

  const handleSubmitRequest = async () => {
    const storeName = (isStoreUser && userAssignedStore ? userAssignedStore : selectedStore).trim();
    if (!storeName) {
      onShowToast('Pilih Store peminta terlebih dahulu.', 'warning');
      return;
    }
    if (draftItems.length === 0) {
      onShowToast('Tambahkan minimal 1 produk yang diminta.', 'warning');
      return;
    }
    if (deliveryOption === 'instan_sameday' && !instantAck) {
      onShowToast(
        'Centang konfirmasi koordinasi stok terlebih dahulu sebelum mengajukan opsi Instan / Same Day.',
        'warning'
      );
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const totalQty = draftItems.reduce((s, it) => s + (Number(it.qty) || 1), 0);
      const rec: StoreProductRequestRecord = {
        id: `rqs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        request_no: generateStoreServiceTicketNo('RQS'),
        store_name: getFullStoreName(storeName) || storeName,
        store_code: getStoreCode(storeName) || '',
        pic_store: picStore.trim() || session?.name || session?.username || '',
        created_by_username: session?.username || '',
        delivery_option: deliveryOption,
        coordination_status:
          deliveryOption === 'instan_sameday' ? 'waiting_wh_confirm' : 'not_required',
        coordination_note: '',
        instant_courier_note:
          deliveryOption === 'instan_sameday'
            ? 'Menunggu konfirmasi stok tersedia dari Warehouse sebelum pemesanan Instan/Same Day'
            : '',
        purpose: purpose.trim(),
        notes: notes.trim(),
        items: draftItems,
        total_sku: draftItems.length,
        total_qty: totalQty,
        status: 'submitted',
        created_at: nowIso,
        updated_at: nowIso,
      };

      await saveStoreProductRequest(rec);
      setRecords((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);

      notifyStoreServiceEvent({
        title: `Request Produk ${rec.request_no} — ${rec.store_name}`,
        body: `${rec.total_sku} SKU (${rec.total_qty} pcs) · ${
          rec.delivery_option === 'instan_sameday'
            ? 'Instan/Same Day (Butuh Konfirmasi Stok WH)'
            : 'Kurir Internal (Jadwal Store)'
        }`,
        tag: `store-prodreq-${rec.id}`,
      });

      // Untuk Instan/Same Day dari Store, langsung kirim pesan koordinasi awal ke Direct Chat @warehouse
      if (
        deliveryOption === 'instan_sameday' &&
        session?.username?.toLowerCase() !== 'warehouse'
      ) {
        const itemsText = rec.items
          .map((it, i) => {
            const sizeLabel = it.size && it.size !== '-' ? ` — Size ${it.size}` : '';
            return `${i + 1}. ${it.nama_produk}${sizeLabel}\n   SKU: ${it.sku} · *${it.qty} pcs*`;
          })
          .join('\n');
        try {
          await sendDirectChatToWarehouse({
            session,
            text:
              `*KOORDINASI STOK — REQUEST PRODUK (INSTAN / SAME DAY)*\n` +
              `No. Tiket : ${rec.request_no}\n` +
              `Store : ${rec.store_name}\n` +
              `PIC : ${rec.pic_store || '-'}\n` +
              `Keperluan : ${rec.purpose || '-'}\n\n` +
              `*Daftar Produk (${rec.total_sku} SKU · ${rec.total_qty} pcs):*\n` +
              `${itemsText}` +
              (rec.notes ? `\n\n*Catatan:* ${rec.notes}` : '') +
              `\n\nMohon konfirmasi ketersediaan stok sebelum Store memesan kurir Instan / Same Day.`,
            contextTags: [{ type: 'ORDER', code: rec.request_no }],
          });
        } catch {
          // Non-blocking: request already persisted
        }
      }

      onShowToast(
        deliveryOption === 'instan_sameday'
          ? `Request ${rec.request_no} terkirim + pesan koordinasi stok dikirim ke Live Chat Warehouse.`
          : `Request produk ${rec.request_no} (Kurir Internal) berhasil dikirim ke Warehouse.`,
        'success'
      );

      setDraftItems([]);
      setNotes('');
      setCatalogSearch('');
      setInstantAck(false);
      setShowCreateModal(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan request produk.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCoordinateViaLiveChat = async (rec: StoreProductRequestRecord) => {
    if (chatSendingId) return;
    setChatSendingId(rec.id);
    try {
      const isSelfWarehouse = (session?.username || '').trim().toLowerCase() === 'warehouse';
      const targetUser = isSelfWarehouse
        ? rec.created_by_username || resolveStoreUsernameHint(rec.store_code || rec.store_name)
        : 'warehouse';
      const targetDisplay = isSelfWarehouse ? rec.store_name : 'Warehouse Pusat';

      const itemsText = (rec.items || [])
        .map((it, i) => {
          const sizeLabel = it.size && it.size !== '-' ? ` — Size ${it.size}` : '';
          return `${i + 1}. ${it.nama_produk}${sizeLabel}\n   SKU: ${it.sku} · *${it.qty} pcs*`;
        })
        .join('\n');

      const res = await sendDirectChatToWarehouse({
        session,
        targetUsernameOverride: targetUser,
        targetDisplayNameOverride: targetDisplay,
        openChatPanel: true,
        contextTags: [{ type: 'ORDER', code: rec.request_no }],
        text:
          `*KOORDINASI REQUEST PRODUK STORE*\n` +
          `No. Tiket : ${rec.request_no}\n` +
          `Store : ${rec.store_name}\n` +
          `Pengiriman : ${
            rec.delivery_option === 'instan_sameday' ? 'Instan / Same Day' : 'Kurir Internal'
          }\n\n` +
          `*Daftar Produk:*\n` +
          `${itemsText}`,
      });
      if (!res.success) {
        onShowToast(res.error || 'Gagal membuka Live Chat koordinasi.', 'warning');
      } else {
        onShowToast(`Pesan koordinasi terkirim ke Live Chat langsung ${targetDisplay}.`, 'success');
      }
    } finally {
      setChatSendingId(null);
    }
  };

  const handleConfirmStockSafe = async (rec: StoreProductRequestRecord) => {
    try {
      const actor = session?.name || getUserPersonName(session?.username || '') || session?.username || 'Warehouse';
      const nowIso = new Date().toISOString();
      const updated: StoreProductRequestRecord = {
        ...rec,
        status: 'coordinated',
        coordination_status: 'stock_confirmed',
        coordination_confirmed_by: actor,
        coordination_confirmed_at: nowIso,
        coordination_note: 'Stok dikonfirmasi aman oleh Warehouse. Store dipersilakan memesan kurir Instan/Same Day.',
        updated_at: nowIso,
      };
      await saveStoreProductRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));

      const storeUser = updated.created_by_username || resolveStoreUsernameHint(updated.store_code || updated.store_name);
      if (storeUser && session?.username?.toLowerCase() !== storeUser.toLowerCase()) {
        try {
          await sendDirectChatToWarehouse({
            session,
            targetUsernameOverride: storeUser,
            targetDisplayNameOverride: updated.store_name,
            contextTags: [{ type: 'ORDER', code: updated.request_no }],
            text:
              `*KONFIRMASI STOK AMAN*\n` +
              `No. Tiket : ${updated.request_no}\n` +
              `Store : ${updated.store_name}\n` +
              `Total : *${updated.total_sku} SKU · ${updated.total_qty} pcs*\n` +
              `Dikonfirmasi : ${actor}\n\n` +
              `Stok tersedia di Gudang Pusat. Silakan lanjutkan pemesanan kurir Instan / Same Day.`,
          });
        } catch {
          // Non-blocking
        }
      }

      onShowToast(`Stok ${rec.request_no} dikonfirmasi aman & notifikasi dikirim ke ${rec.store_name}.`, 'success');
    } catch {
      onShowToast('Gagal memperbarui konfirmasi stok.', 'error');
    }
  };

  const handleMarkStockSold = async (rec: StoreProductRequestRecord) => {
    try {
      const actor = session?.name || getUserPersonName(session?.username || '') || session?.username || 'Warehouse';
      const nowIso = new Date().toISOString();
      const updated: StoreProductRequestRecord = {
        ...rec,
        status: 'cancelled',
        coordination_status: 'stock_sold',
        coordination_confirmed_by: actor,
        coordination_confirmed_at: nowIso,
        coordination_note: 'Stok kosong / sold di Warehouse. Jangan pesan kurir Instan/Same Day.',
        updated_at: nowIso,
      };
      await saveStoreProductRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setConfirmSoldId(null);

      const storeUser = updated.created_by_username || resolveStoreUsernameHint(updated.store_code || updated.store_name);
      if (storeUser && session?.username?.toLowerCase() !== storeUser.toLowerCase()) {
        try {
          await sendDirectChatToWarehouse({
            session,
            targetUsernameOverride: storeUser,
            targetDisplayNameOverride: updated.store_name,
            contextTags: [{ type: 'ORDER', code: updated.request_no }],
            text:
              `*INFO STOK KOSONG / SOLD*\n` +
              `No. Tiket : ${updated.request_no}\n` +
              `Store : ${updated.store_name}\n` +
              `Dicek Oleh : ${actor}\n\n` +
              `Stok untuk request ini sedang kosong di Gudang Pusat. Mohon *tidak* memesan kurir Instan / Same Day.`,
          });
        } catch {
          // Non-blocking
        }
      }

      onShowToast(`Request ${rec.request_no} ditandai Stok Sold / Dibatalkan.`, 'info');
    } catch {
      onShowToast('Gagal memperbarui status.', 'error');
    }
  };

  const handleSaveInternalSchedule = async () => {
    if (!scheduleRec || !scheduleDate.trim()) {
      onShowToast('Pilih tanggal jadwal kirim kurir internal.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const actor = session?.name || getUserPersonName(session?.username || '') || session?.username || 'Warehouse';
      const updated: StoreProductRequestRecord = {
        ...scheduleRec,
        status: 'scheduled',
        shipping_schedule_date: scheduleDate.trim(),
        coordination_note: scheduleNote.trim(),
        processed_by: actor,
        processed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await saveStoreProductRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      onShowToast(`Jadwal kurir internal ${updated.request_no} disimpan (${updated.shipping_schedule_date}).`, 'success');
      setScheduleRec(null);
      setScheduleDate('');
      setScheduleNote('');
    } catch {
      onShowToast('Gagal menyimpan jadwal kirim.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (rec: StoreProductRequestRecord, nextStatus: StoreProductRequestStatus) => {
    try {
      const updated: StoreProductRequestRecord = {
        ...rec,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      };
      await saveStoreProductRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      onShowToast(`Status ${rec.request_no} diubah ke ${STATUS_META[nextStatus].label}.`, 'success');
    } catch {
      onShowToast('Gagal memperbarui status.', 'error');
    }
  };

  const handleDelete = async (rec: StoreProductRequestRecord) => {
    try {
      await deleteStoreProductRequest(rec.id);
      setRecords((prev) => prev.filter((x) => x.id !== rec.id));
      setConfirmDeleteId(null);
      onShowToast(`Request ${rec.request_no} dihapus.`, 'info');
    } catch {
      onShowToast('Gagal menghapus request.', 'error');
    }
  };

  const scopedRecords = useMemo(() => {
    return records.filter((r) => {
      if (isStoreUser && !userIsAdmin) {
        if (!doesRecordBelongToStoreSession(r, session, userAssignedStore)) return false;
      }
      if (deliveryFilter !== 'all' && r.delivery_option !== deliveryFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (deferredSearchList.trim()) {
        const q = deferredSearchList.trim().toLowerCase();
        const hay = [
          r.request_no,
          r.store_name,
          r.pic_store,
          r.purpose,
          r.notes,
          ...(r.items || []).map((i) => `${i.sku} ${i.nama_produk}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, isStoreUser, userIsAdmin, session, userAssignedStore, deliveryFilter, statusFilter, deferredSearchList]);

  return (
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="min-w-[220px] flex-1">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Request Produk ke Store
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {scopedRecords.length} request · Pengiriman khusus Kurir Internal (jadwal Store) atau Instan/Same Day (wajib koordinasi stok WH terlebih dahulu)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={loading}
              className="h-9 px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="h-9 px-3.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Request Produk</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchList}
              onChange={(e) => setSearchList(e.target.value)}
              placeholder="Cari no. tiket, Store, keperluan, atau SKU..."
              className="w-full h-9 pl-8 pr-8 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-900 dark:text-white"
            />
            {searchList && (
              <button
                type="button"
                onClick={() => setSearchList('')}
                title="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select
            value={deliveryFilter}
            onChange={(e) => setDeliveryFilter(e.target.value as any)}
            className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="all">Semua Opsi Kirim</option>
            <option value="kurir_internal">Kurir Internal (Jadwal)</option>
            <option value="instan_sameday">Instan / Same Day</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="all">Semua Status</option>
            <option value="submitted">Baru Diajukan</option>
            <option value="coordinated">Stok Dikonfirmasi Aman</option>
            <option value="scheduled">Dijadwalkan Kurir Internal</option>
            <option value="shipped">Dikirim ke Store</option>
            <option value="completed">Diterima Store</option>
            <option value="cancelled">Stok Sold / Batal</option>
          </select>
        </div>
      </div>

      {/* Request List */}
      {loading && scopedRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
          Memuat request produk ke Store...
        </div>
      ) : scopedRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <Package className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Belum ada request produk ke Store
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Gunakan menu ini untuk permintaan stok tertentu ke Store (terpisah dari Manual Shipment &amp; Alter) melalui Kurir Internal rutin atau Instan/Same Day dengan koordinasi stok.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {scopedRecords.map((rec) => {
            const st = STATUS_META[rec.status] || STATUS_META.submitted;
            const isInstant = rec.delivery_option === 'instan_sameday';
            const createdStr = rec.created_at
              ? new Date(rec.created_at).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '-';

            return (
              <div
                key={rec.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-[230px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                        {rec.request_no}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${st.toneClass}`}>
                        {st.label}
                      </span>
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1">
                        {isInstant ? (
                          <>
                            <Zap className="w-3 h-3 text-amber-500" /> Instan / Same Day
                          </>
                        ) : (
                          <>
                            <Truck className="w-3 h-3 text-indigo-500" /> Kurir Internal
                          </>
                        )}
                      </span>
                    </div>

                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 tabular-nums">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{rec.store_name}</span>
                      {rec.pic_store && <span>· PIC: {rec.pic_store}</span>}
                      <span>· {createdStr}</span>
                      <span>· {rec.total_sku} SKU ({rec.total_qty} pcs)</span>
                    </div>

                    {rec.purpose && (
                      <div className="mt-1 text-xs text-slate-700 dark:text-slate-200">
                        Keperluan: <span className="font-semibold">{rec.purpose}</span>
                        {rec.notes ? ` · ${rec.notes}` : ''}
                      </div>
                    )}

                    {/* Coordination / Schedule Status Notice */}
                    {isInstant && rec.coordination_status === 'waiting_wh_confirm' && (
                      <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 font-medium">
                        Menunggu konfirmasi stok tersedia dari Warehouse — mohon jangan memesan kurir Instan/Same Day dulu agar tidak terjadi stok sold.
                      </div>
                    )}
                    {isInstant && rec.coordination_status === 'stock_confirmed' && (
                      <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200 font-medium">
                        Stok dikonfirmasi aman oleh {rec.coordination_confirmed_by || 'Warehouse'} — Store aman memesan kurir Instan/Same Day.
                      </div>
                    )}
                    {rec.shipping_schedule_date && (
                      <div className="mt-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                        Jadwal Kurir Internal: <span className="font-mono font-bold">{rec.shipping_schedule_date}</span>
                        {rec.coordination_note ? ` · ${rec.coordination_note}` : ''}
                      </div>
                    )}
                  </div>

                  {/* Role-aware Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCoordinateViaLiveChat(rec)}
                      disabled={chatSendingId === rec.id}
                      className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {chatSendingId === rec.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                      )}
                      <span>{isWarehouseSide ? 'Chat Store' : 'Koordinasi Chat WH'}</span>
                    </button>

                    {isWarehouseSide && rec.status !== 'completed' && rec.status !== 'cancelled' && (
                      <>
                        {isInstant && rec.coordination_status === 'waiting_wh_confirm' && (
                          <button
                            type="button"
                            onClick={() => void handleConfirmStockSafe(rec)}
                            className="h-8 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Konfirmasi Stok Aman</span>
                          </button>
                        )}
                        {!isInstant && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleRec(rec);
                              setScheduleDate(rec.shipping_schedule_date || new Date().toISOString().slice(0, 10));
                              setScheduleNote(rec.coordination_note || 'Ikut jadwal kirim rutin Store');
                            }}
                            className="h-8 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Jadwalkan Kurir</span>
                          </button>
                        )}
                        {(rec.status === 'coordinated' || rec.status === 'scheduled') && (
                          <button
                            type="button"
                            onClick={() => void handleAdvanceStatus(rec, 'shipped')}
                            className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Tandai Dikirim</span>
                          </button>
                        )}
                        {confirmSoldId === rec.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleMarkStockSold(rec)}
                              className="h-8 px-2.5 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer whitespace-nowrap"
                            >
                              Yakin Sold?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSoldId(null)}
                              className="h-8 px-2 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmSoldId(rec.id)}
                            className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 cursor-pointer whitespace-nowrap"
                          >
                            Stok Sold
                          </button>
                        )}
                      </>
                    )}

                    {rec.status === 'shipped' && (
                      <button
                        type="button"
                        onClick={() => void handleAdvanceStatus(rec, 'completed')}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Diterima Store</span>
                      </button>
                    )}

                    {(userIsAdmin || rec.status === 'submitted') && (
                      confirmDeleteId === rec.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(rec)}
                            className="h-8 px-2.5 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer whitespace-nowrap"
                          >
                            Hapus?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rec.id)}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                          title="Hapus request"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Items: Native Mobile List (< md) + Desktop Table (>= md) */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {(rec.items || []).map((it) => (
                      <div key={it.id || it.sku} className="py-2 flex items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {it.nama_produk}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {it.sku} · Size {it.size || '-'}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {it.qty} pcs
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[10px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                          <th className="py-1.5 pr-3">SKU</th>
                          <th className="py-1.5 pr-3">Nama Produk</th>
                          <th className="py-1.5 pr-3 text-center">Size</th>
                          <th className="py-1.5 text-right">Qty Diminta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {(rec.items || []).map((it) => (
                          <tr key={it.id || it.sku}>
                            <td className="py-1.5 pr-3 font-mono font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                              {it.sku}
                            </td>
                            <td className="py-1.5 pr-3 font-medium text-slate-800 dark:text-slate-100">
                              {it.nama_produk}
                            </td>
                            <td className="py-1.5 pr-3 text-center text-slate-600 dark:text-slate-300">
                              {it.size || '-'}
                            </td>
                            <td className="py-1.5 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                              {it.qty} pcs
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Request Produk Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Request Produk Tertentu ke Store
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Khusus permintaan produk untuk dikirim ke Store (bukan pesanan customer Manual Shipment / Alter).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    Store Peminta
                  </label>
                  {isStoreUser && userAssignedStore ? (
                    <div className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                      <Store className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">{userAssignedStore}</span>
                    </div>
                  ) : (
                    <select
                      value={selectedStore}
                      onChange={(e) => setSelectedStore(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {DEFAULT_OUTLETS.map((o) => (
                        <option key={o.nama} value={o.nama}>
                          {o.nama}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    PIC Store
                  </label>
                  <input
                    type="text"
                    value={picStore}
                    onChange={(e) => setPicStore(e.target.value)}
                    placeholder="Nama PIC Store"
                    className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    Keperluan Request
                  </label>
                  <select
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Permintaan Customer di Store">Permintaan Customer di Store</option>
                    <option value="Lengkapi Size / Serian Display">Lengkapi Size / Serian Display</option>
                    <option value="Replenish Cepat Store">Replenish Cepat Store</option>
                    <option value="Kebutuhan VIP / Event Store">Kebutuhan VIP / Event Store</option>
                  </select>
                </div>
              </div>

              {/* Strict 2 Delivery Options */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  Opsi Pengiriman (Hanya Tersedia 2 Metode)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeliveryOption('kurir_internal')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      deliveryOption === 'kurir_internal'
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Truck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span>Kurir Internal (Ikuti Jadwal Kirim)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Barang disiapkan Warehouse dan dikirim bersamaan dengan jadwal pengiriman rutin ke Store.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeliveryOption('instan_sameday')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      deliveryOption === 'instan_sameday'
                        ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Zap className="w-4 h-4 text-amber-500" />
                      <span>Instan / Same Day (Wajib Koordinasi)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Pengambilan cepat oleh kurir Instan/Same Day setelah stok dikonfirmasi aman oleh Warehouse.
                    </p>
                  </button>
                </div>

                {deliveryOption === 'instan_sameday' && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <strong>Wajib Koordinasi Sebelum Pemesanan Instan/Same Day:</strong> Sistem otomatis mengirim pesan koordinasi ke Live Chat Warehouse. Mohon tunggu konfirmasi stok aman dari tim Warehouse sebelum memesan kurir untuk menghindari stok sold.
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 dark:text-amber-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={instantAck}
                        onChange={(e) => setInstantAck(e.target.checked)}
                        className="rounded border-amber-400 text-indigo-600"
                      />
                      <span>Saya memahami &amp; akan menunggu konfirmasi stok WH sebelum memesan kurir Instan/Same Day.</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Product Search */}
              <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  Pilih Produk dari Master Katalog
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Ketik SKU atau sebagian nama produk..."
                    className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-white"
                  />
                </div>

                {catalogMatches.length > 0 && (
                  <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {catalogMatches.map((m) => (
                      <button
                        key={m.sku}
                        type="button"
                        onClick={() => handleAddDraftItem(m)}
                        className="w-full px-3 py-2 text-left hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{m.name}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {m.sku} · Size {m.size} · Ref. Stok WH: {m.whStock}
                          </div>
                        </div>
                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 shrink-0 inline-flex items-center gap-1">
                          <Plus className="w-3.5 h-3.5" /> Tambah
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {draftItems.length > 0 && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {draftItems.map((it) => (
                      <div key={it.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {it.nama_produk}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {it.sku} · Size {it.size}
                            {typeof it.wh_stock_ref === 'number' ? ` · Ref WH: ${it.wh_stock_ref}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, qty: Math.max(1, x.qty - 1) } : x))
                              )
                            }
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center font-mono text-xs font-bold">{it.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, qty: x.qty + 1 } : x))
                              )
                            }
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraftItems((prev) => prev.filter((x) => x.id !== it.id))}
                            className="w-7 h-7 rounded-md text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Mis. dibutuhkan sebelum akhir pekan / keterangan khusus"
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="h-9 px-3.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitRequest()}
                disabled={saving || draftItems.length === 0}
                className="h-9 px-4 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Kirim Request Produk</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Internal Courier Modal */}
      {scheduleRec && (
        <div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Jadwal Kurir Internal Store
              </h4>
              <button
                type="button"
                onClick={() => setScheduleRec(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{scheduleRec.request_no}</span> ·{' '}
              {scheduleRec.store_name} ({scheduleRec.total_qty} pcs)
            </p>
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Pengiriman
                </label>
                <input
                  type="date"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Jadwal
                </label>
                <input
                  type="text"
                  value={scheduleNote}
                  onChange={(e) => setScheduleNote(e.target.value)}
                  placeholder="Mis. Ikut kloter pengiriman kurir internal"
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScheduleRec(null)}
                className="h-9 px-3 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSaveInternalSchedule()}
                disabled={saving}
                className="h-9 px-4 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Simpan Jadwal</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
