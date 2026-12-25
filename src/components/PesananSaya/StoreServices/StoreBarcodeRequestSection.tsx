import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Calendar,
  Check,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../../types';
import {
  BarcodeRequestStatus,
  StoreBarcodeRequestItem,
  StoreBarcodeRequestRecord,
  deleteStoreBarcodeRequest,
  doesRecordBelongToStoreSession,
  fetchStoreBarcodeRequests,
  generateStoreServiceTicketNo,
  notifyStoreServiceEvent,
  resolveStoreUsernameHint,
  saveStoreBarcodeRequest,
  sendDirectChatToWarehouse,
} from '../../../services/storeServicesHubService';
import { DEFAULT_OUTLETS, getFullStoreName } from '../../../services/gasManualShipment';
import { getStoreCode } from '../../../utils/transactionGenerator';
import { extractSizeFromSku, rankProductPartialMatches } from '../../../utils/sortUtils';
import { formatRetailProductName, sanitizeLabelVariant } from '../../../utils/csvToolsUtils';
import {
  ThermalPrintItem,
  executeDirectInPageThermalPrint,
  loadThermalBarcodeConfig,
} from '../../../utils/thermalBarcodeEngine';
import { getUserPersonName } from '../../../utils/userResolver';
import { lookupProductBySku } from '../../../utils/productLookup';

interface StoreBarcodeRequestSectionProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  isStoreUser: boolean;
  userAssignedStore: string;
  userIsAdmin: boolean;
  focusedQuery?: string;
  focusToken?: number;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

interface CatalogVariant {
  sku: string;
  name: string;
  size: string;
  category: string;
  price: string;
}

interface CatalogGroup {
  productName: string;
  category: string;
  variants: CatalogVariant[];
}

function resolveItemPrice(p: ProductItem): number {
  const direct = Number(p.price) || 0;
  if (direct > 0) return direct;
  const ch = (p as any).dealpos_channels;
  if (ch && typeof ch === 'object') {
    const tp = Number(ch.TP || ch.tp || 0);
    if (tp > 0) return tp;
  }
  return 0;
}

const STATUS_META: Record<
  BarcodeRequestStatus,
  { label: string; toneClass: string }
> = {
  pending: {
    label: 'Menunggu Cetak WH',
    toneClass:
      'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  },
  printed: {
    label: 'Sudah Diproses (Dicetak)',
    toneClass:
      'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  shipped: {
    label: 'Dijadwalkan / Dikirim ke Store',
    toneClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  completed: {
    label: 'Diterima Store',
    toneClass:
      'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
  },
  cancelled: {
    label: 'Dibatalkan',
    toneClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

export const StoreBarcodeRequestSection: React.FC<StoreBarcodeRequestSectionProps> = ({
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
  const [records, setRecords] = useState<StoreBarcodeRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [scheduleModalRec, setScheduleModalRec] = useState<StoreBarcodeRequestRecord | null>(null);
  const [scheduleDateInput, setScheduleDateInput] = useState('');
  const [scheduleNoteInput, setScheduleNoteInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Filter states
  const [statusFilter, setStatusFilter] = useState<'all' | BarcodeRequestStatus>('all');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [searchList, setSearchList] = useState('');
  const deferredSearchList = useDeferredValue(searchList);

  // Create Modal states (mirrors CetakBarcodeProdukView queue builder)
  const [selectedStore, setSelectedStore] = useState<string>(
    userAssignedStore || getFullStoreName(session?.store_name || session?.store_code || '') || DEFAULT_OUTLETS[0]?.nama || ''
  );
  const [picStore, setPicStore] = useState<string>(
    session?.name || getUserPersonName(session?.username || '') || ''
  );
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<StoreBarcodeRequestItem[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const deferredCatalogSearch = useDeferredValue(catalogSearch);
  const [showManualRow, setShowManualRow] = useState(false);
  const [manualItem, setManualItem] = useState({ sku: '', name: '', size: '', price: '', qty: '1' });
  const [notifyViaChat, setNotifyViaChat] = useState(true);

  const loadData = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const { items } = await fetchStoreBarcodeRequests(force);
      setRecords(items);
    } catch {
      onShowToast('Gagal memuat daftar permintaan barcode.', 'error');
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
      setStatusFilter('all');
      setStoreFilter('ALL');
      setSearchList(focusedQuery.trim());
    }
  }, [focusedQuery, focusToken]);

  // Catalog lookup grouped by product name (0-byte egress)
  const catalogEntries = useMemo<CatalogVariant[]>(() => {
    if (!showCreateModal) return [];
    const seen = new Set<string>();
    const out: CatalogVariant[] = [];
    for (const p of productCatalog) {
      const sku = String((p as any).sku || p.k || '').trim();
      if (!sku) continue;
      const upper = sku.toUpperCase();
      if (seen.has(upper)) continue;
      seen.add(upper);
      const rawName = String(p.p || p.n || sku).trim();
      const rawSize = String(p.s || extractSizeFromSku(sku) || '').trim();
      const priceVal = resolveItemPrice(p);
      out.push({
        sku,
        name: formatRetailProductName(rawName),
        size: sanitizeLabelVariant(rawSize) || rawSize || '-',
        category: String(p.category || p.c || 'Pakaian').trim(),
        price: priceVal > 0 ? String(priceVal) : '0',
      });
    }
    return out;
  }, [productCatalog, showCreateModal]);

  const catalogGroups = useMemo<CatalogGroup[]>(() => {
    const q = deferredCatalogSearch.trim();
    if (!q || !showCreateModal) return [];
    const matched = rankProductPartialMatches(
      q,
      catalogEntries,
      (v) => ({ sku: v.sku, name: v.name, size: v.size, category: v.category }),
      120
    );
    const map = new Map<string, CatalogGroup>();
    for (const item of matched) {
      const key = item.name || 'Produk';
      let g = map.get(key);
      if (!g) {
        g = { productName: key, category: item.category, variants: [] };
        map.set(key, g);
      }
      g.variants.push(item);
    }
    return Array.from(map.values());
  }, [deferredCatalogSearch, catalogEntries, showCreateModal]);

  const scopedRecords = useMemo(() => {
    return records.filter((r) => {
      if (isStoreUser && !userIsAdmin) {
        if (!doesRecordBelongToStoreSession(r, session, userAssignedStore)) return false;
      }
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (storeFilter !== 'ALL' && r.store_name !== storeFilter) return false;
      if (deferredSearchList.trim()) {
        const q = deferredSearchList.trim().toLowerCase();
        const hay = [
          r.request_no,
          r.store_name,
          r.pic_store,
          r.notes,
          ...(r.items || []).map((i) => `${i.sku} ${i.nama_produk} ${i.size}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, isStoreUser, userIsAdmin, session, userAssignedStore, statusFilter, storeFilter, deferredSearchList]);

  const availableStores = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.store_name) set.add(r.store_name);
    });
    return Array.from(set).sort();
  }, [records]);

  const kpiCounts = useMemo(() => {
    const base = isStoreUser && !userIsAdmin
      ? records.filter((r) => doesRecordBelongToStoreSession(r, session, userAssignedStore))
      : records;
    return {
      total: base.length,
      pending: base.filter((r) => r.status === 'pending').length,
      printed: base.filter((r) => r.status === 'printed').length,
      shipped: base.filter((r) => r.status === 'shipped').length,
    };
  }, [records, isStoreUser, userIsAdmin, session, userAssignedStore]);

  const handleAddVariant = (v: CatalogVariant) => {
    setDraftItems((prev) => {
      const idx = prev.findIndex((it) => it.sku.toUpperCase() === v.sku.toUpperCase());
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sku: v.sku,
          nama_produk: v.name,
          size: v.size,
          price: v.price || '0',
          qty: 1,
        },
        ...prev,
      ];
    });
  };

  const handleAddManualItem = () => {
    const sku = manualItem.sku.trim().toUpperCase();
    const matchedLookup = sku ? lookupProductBySku(sku, productCatalog) : undefined;
    const hasMaster = Boolean(matchedLookup?.found);
    const resolvedName = hasMaster
      ? formatRetailProductName(String(matchedLookup!.nama_produk || sku))
      : manualItem.name.trim();
    const resolvedSize = hasMaster
      ? sanitizeLabelVariant(String(matchedLookup!.size || extractSizeFromSku(sku) || '')) ||
        String(matchedLookup!.size || '-').trim()
      : manualItem.size.trim() || sanitizeLabelVariant(extractSizeFromSku(sku) || '') || '-';
    const resolvedPrice =
      hasMaster && matchedLookup?.masterItem
        ? String(resolveItemPrice(matchedLookup.masterItem) || 0)
        : manualItem.price.replace(/[^\d]/g, '') || '0';
    const qty = Math.max(1, parseInt(manualItem.qty || '1', 10) || 1);
    if (!sku || !resolvedName) {
      onShowToast('Isi minimal SKU dan Nama Produk.', 'warning');
      return;
    }
    setDraftItems((prev) => {
      const idx = prev.findIndex((it) => it.sku.toUpperCase() === sku);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + qty };
        return next;
      }
      return [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sku,
          nama_produk: resolvedName,
          size: resolvedSize || '-',
          price: resolvedPrice,
          qty,
        },
        ...prev,
      ];
    });
    setManualItem({ sku: '', name: '', size: '', price: '', qty: '1' });
    setShowManualRow(false);
  };

  const handleUpdateDraftQty = (id: string, qty: number) => {
    const clean = Math.max(1, Math.min(999, Math.round(qty) || 1));
    setDraftItems((prev) => prev.map((it) => (it.id === id ? { ...it, qty: clean } : it)));
  };

  const handleRemoveDraftItem = (id: string) => {
    setDraftItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleSubmitRequest = async () => {
    const storeName = (isStoreUser && userAssignedStore ? userAssignedStore : selectedStore).trim();
    if (!storeName) {
      onShowToast('Pilih Store peminta terlebih dahulu.', 'warning');
      return;
    }
    if (draftItems.length === 0) {
      onShowToast('Tambahkan minimal 1 produk untuk permintaan barcode.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const totalQty = draftItems.reduce((s, it) => s + (Number(it.qty) || 1), 0);
      const rec: StoreBarcodeRequestRecord = {
        id: `brc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        request_no: generateStoreServiceTicketNo('BRC'),
        store_name: getFullStoreName(storeName) || storeName,
        store_code: getStoreCode(storeName) || '',
        pic_store: picStore.trim() || session?.name || session?.username || '',
        created_by_username: session?.username || '',
        status: 'pending',
        notes: notes.trim(),
        items: draftItems,
        total_sku: draftItems.length,
        total_qty: totalQty,
        created_at: nowIso,
        updated_at: nowIso,
      };

      await saveStoreBarcodeRequest(rec);
      setRecords((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);

      notifyStoreServiceEvent({
        title: `Permintaan Barcode ${rec.request_no} — ${rec.store_name}`,
        body: `${rec.total_sku} SKU (${rec.total_qty} stiker) menunggu cetak di Warehouse.`,
        tag: `store-barcode-${rec.id}`,
      });

      if (notifyViaChat && isStoreUser && session?.username?.toLowerCase() !== 'warehouse') {
        const previewLines = rec.items
          .slice(0, 6)
          .map((it, idx) => {
            const sizeLabel = it.size && it.size !== '-' ? ` — Size ${it.size}` : '';
            return `${idx + 1}. ${it.nama_produk}${sizeLabel}\n   SKU: ${it.sku} · *${it.qty} stiker*`;
          })
          .join('\n');
        const extraLine =
          rec.items.length > 6 ? `\n   ... +${rec.items.length - 6} SKU lainnya` : '';
        try {
          await sendDirectChatToWarehouse({
            session,
            text:
              `*PERMINTAAN CETAK BARCODE*\n` +
              `No. Tiket : ${rec.request_no}\n` +
              `Store : ${rec.store_name}\n` +
              `PIC : ${rec.pic_store || '-'}\n` +
              `Total : *${rec.total_sku} SKU · ${rec.total_qty} stiker*\n\n` +
              `*Daftar Produk:*\n` +
              `${previewLines}${extraLine}` +
              (rec.notes ? `\n\n*Catatan:* ${rec.notes}` : ''),
            contextTags: [{ type: 'ORDER', code: rec.request_no }],
          });
        } catch {
          // Non-blocking: request already persisted
        }
      }

      onShowToast(`Permintaan barcode ${rec.request_no} berhasil dikirim ke Warehouse.`, 'success');
      setDraftItems([]);
      setNotes('');
      setCatalogSearch('');
      setShowCreateModal(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan permintaan barcode.', 'error');
    } finally {
      setSaving(false);
    }
  };

  /**
   * Cetak stiker thermal 50x20mm langsung dari daftar permintaan dengan Stiker Penanda Store di awal
   * + otomatis menandai permintaan sebagai "Sudah Diproses (Dicetak)".
   */
  const handleWarehousePrintRequest = async (rec: StoreBarcodeRequestRecord) => {
    if (printingId) return;
    setPrintingId(rec.id);
    try {
      const cfg = loadThermalBarcodeConfig();
      const todayLabel = new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      const flatLabels: ThermalPrintItem[] = [
        {
          isDivider: true,
          outletName: rec.store_name,
          outletCode: rec.store_code || getStoreCode(rec.store_name) || 'STORE',
          dividerSubtitle: rec.request_no,
          totalQty: rec.total_qty,
          totalSku: rec.total_sku,
          date: todayLabel,
        },
      ];

      for (const it of rec.items || []) {
        const qty = Math.max(1, Number(it.qty) || 1);
        for (let i = 0; i < qty; i++) {
          flatLabels.push({
            sku: it.sku,
            barcode: it.sku,
            name: it.nama_produk,
            size: it.size,
            price: it.price || '0',
          });
        }
      }

      const perRow = cfg.lineMode === '2' ? 2 : 1;
      const pages: Array<Array<ThermalPrintItem | null>> = [];
      for (let i = 0; i < flatLabels.length; i += perRow) {
        if (perRow === 2) {
          pages.push([flatLabels[i] || null, flatLabels[i + 1] || null]);
        } else {
          pages.push([flatLabels[i] || null]);
        }
      }

      await executeDirectInPageThermalPrint(pages, cfg);

      // Tandai otomatis sebagai Sudah Diproses (Dicetak) jika masih pending
      if (rec.status === 'pending') {
        const actor = session?.name || getUserPersonName(session?.username || '') || session?.username || 'Warehouse';
        const updated: StoreBarcodeRequestRecord = {
          ...rec,
          status: 'printed',
          printed_by: actor,
          printed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        await saveStoreBarcodeRequest(updated);
        setRecords((prev) => prev.map((x) => (x.id === rec.id ? updated : x)));
        onShowToast(
          `Barcode ${rec.request_no} (${rec.store_name}) dicetak dengan penanda Store & ditandai Sudah Diproses.`,
          'success'
        );
      } else {
        onShowToast(`Cetak ulang barcode ${rec.request_no} (${rec.store_name}) siap.`, 'info');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyiapkan cetakan thermal barcode.', 'error');
    } finally {
      setPrintingId(null);
    }
  };

  const handleSaveShippingSchedule = async () => {
    if (!scheduleModalRec) return;
    if (!scheduleDateInput.trim()) {
      onShowToast('Pilih tanggal jadwal pengiriman ke Store.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const updated: StoreBarcodeRequestRecord = {
        ...scheduleModalRec,
        status: 'shipped',
        shipping_schedule_date: scheduleDateInput.trim(),
        shipping_note: scheduleNoteInput.trim(),
        shipped_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await saveStoreBarcodeRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));

      const storeUser = updated.created_by_username || resolveStoreUsernameHint(updated.store_code || updated.store_name);
      if (storeUser && session?.username?.toLowerCase() !== storeUser.toLowerCase()) {
        try {
          await sendDirectChatToWarehouse({
            session,
            targetUsernameOverride: storeUser,
            targetDisplayNameOverride: updated.store_name,
            text:
              `*JADWAL KIRIM BARCODE PENGGANTI*\n` +
              `No. Tiket : ${updated.request_no}\n` +
              `Store : ${updated.store_name}\n` +
              `Status : *Sudah Dicetak & Dijadwalkan Kirim*\n` +
              `Jadwal Kirim : *${updated.shipping_schedule_date}*` +
              (updated.shipping_note ? `\n\n*Catatan Gudang:* ${updated.shipping_note}` : ''),
            contextTags: [{ type: 'ORDER', code: updated.request_no }],
          });
        } catch {
          // Non-blocking: schedule already saved
        }
      }

      onShowToast(`Jadwal kirim barcode ${updated.request_no} ke ${updated.store_name} tersimpan.`, 'success');
      setScheduleModalRec(null);
      setScheduleDateInput('');
      setScheduleNoteInput('');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan jadwal pengiriman.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkCompleted = async (rec: StoreBarcodeRequestRecord) => {
    try {
      const updated: StoreBarcodeRequestRecord = {
        ...rec,
        status: 'completed',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await saveStoreBarcodeRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === rec.id ? updated : x)));
      onShowToast(`Permintaan barcode ${rec.request_no} ditandai Diterima Store.`, 'success');
    } catch {
      onShowToast('Gagal memperbarui status.', 'error');
    }
  };

  const handleDeleteRecord = async (rec: StoreBarcodeRequestRecord) => {
    try {
      await deleteStoreBarcodeRequest(rec.id);
      setRecords((prev) => prev.filter((x) => x.id !== rec.id));
      setConfirmDeleteId(null);
      onShowToast(`Permintaan ${rec.request_no} dihapus.`, 'info');
    } catch {
      onShowToast('Gagal menghapus permintaan.', 'error');
    }
  };

  const draftTotalQty = useMemo(
    () => draftItems.reduce((sum, it) => sum + (Number(it.qty) || 1), 0),
    [draftItems]
  );

  return (
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="min-w-[220px] flex-1">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Permintaan Barcode Pengganti
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {kpiCounts.total} permintaan · {kpiCounts.pending} menunggu cetak · {kpiCounts.printed} sudah diproses · {kpiCounts.shipped} dijadwalkan kirim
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
              <span>Buat Permintaan Barcode</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchList}
              onChange={(e) => setSearchList(e.target.value)}
              placeholder="Cari no. tiket, SKU, nama produk, atau Store..."
              className="w-full h-9 pl-8 pr-8 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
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
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="all">Semua Status</option>
            <option value="pending">Menunggu Cetak WH</option>
            <option value="printed">Sudah Diproses (Dicetak)</option>
            <option value="shipped">Dijadwalkan / Dikirim</option>
            <option value="completed">Diterima Store</option>
          </select>

          {isWarehouseSide && availableStores.length > 0 && (
            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
              className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Semua Store</option>
              {availableStores.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Request List */}
      {loading && scopedRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
          Memuat daftar permintaan barcode...
        </div>
      ) : scopedRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <Barcode className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Belum ada permintaan cetak barcode
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Store dapat menambahkan beberapa SKU beserta qty yang perlu dicetak ulang agar tim Warehouse langsung mencetak dengan penanda Store dan mengirim mengikuti jadwal rutin.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {scopedRecords.map((rec) => {
            const st = STATUS_META[rec.status] || STATUS_META.pending;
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
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                        {rec.request_no}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${st.toneClass}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{rec.store_name}</span>
                      {rec.pic_store && <span>· PIC: {rec.pic_store}</span>}
                      <span>· {createdStr}</span>
                      <span>· {rec.total_sku} SKU ({rec.total_qty} stiker)</span>
                    </div>
                    {rec.printed_by && (
                      <div className="mt-1 text-[11px] text-blue-700 dark:text-blue-300">
                        Dicetak oleh {rec.printed_by}
                        {rec.printed_at
                          ? ` · ${new Date(rec.printed_at).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ''}
                      </div>
                    )}
                    {rec.shipping_schedule_date && (
                      <div className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                        Jadwal Kirim ke Store: <span className="font-mono font-bold">{rec.shipping_schedule_date}</span>
                        {rec.shipping_note ? ` · ${rec.shipping_note}` : ''}
                      </div>
                    )}
                    {rec.notes && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        Catatan: {rec.notes}
                      </p>
                    )}
                  </div>

                  {/* Role-aware Action Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isWarehouseSide && rec.status !== 'cancelled' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleWarehousePrintRequest(rec)}
                          disabled={printingId === rec.id}
                          className="h-8 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          title="Cetak stiker 50x20mm diawali stiker pembatas nama Store & tandai Sudah Diproses"
                        >
                          {printingId === rec.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Printer className="w-3.5 h-3.5" />
                          )}
                          <span>{rec.status === 'pending' ? 'Cetak & Tandai Diproses' : 'Cetak Ulang'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleModalRec(rec);
                            setScheduleDateInput(rec.shipping_schedule_date || new Date().toISOString().slice(0, 10));
                            setScheduleNoteInput(rec.shipping_note || 'Ikut jadwal pengiriman rutin Store');
                          }}
                          className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Atur Jadwal Kirim</span>
                        </button>
                      </>
                    )}

                    {(rec.status === 'shipped' || (isWarehouseSide && rec.status === 'printed')) && (
                      <button
                        type="button"
                        onClick={() => void handleMarkCompleted(rec)}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Tandai Diterima</span>
                      </button>
                    )}

                    {(userIsAdmin || rec.status === 'pending') && (
                      confirmDeleteId === rec.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteRecord(rec)}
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
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-200 dark:hover:border-rose-800 inline-flex items-center justify-center cursor-pointer"
                          title="Hapus permintaan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Items: Native Mobile List (< md) + Desktop Table (>= md) */}
                <div className="mt-3 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {(rec.items || []).map((it) => (
                      <div key={it.id || it.sku} className="py-2 flex items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {it.nama_produk}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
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
                          <th className="py-1.5 text-right">Qty Stiker</th>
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

      {/* Create Barcode Request Modal (Mirrors CetakBarcodeProdukView Input) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Input Daftar Permintaan Cetak Barcode
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih produk dan jumlah stiker pengganti (bisa multiple SKU dalam satu permintaan).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Store & PIC Info */}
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
                    Catatan / Alasan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Mis. hangtag rusak / barcode lepas"
                    className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Catalog Search (Mirrors CetakBarcodeProdukView) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Cari Produk dari Katalog Master ({productCatalog.length.toLocaleString('id-ID')} SKU)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowManualRow((v) => !v)}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {showManualRow ? 'Tutup Input Manual' : '+ Input SKU Manual'}
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Ketik sebagian nama produk atau kode SKU (contoh: dres s, 2601...)"
                    className="w-full h-10 pl-9 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                {showManualRow && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                    <input
                      type="text"
                      value={manualItem.sku}
                      onChange={(e) => setManualItem((p) => ({ ...p, sku: e.target.value }))}
                      placeholder="SKU"
                      className="h-9 px-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={manualItem.name}
                      onChange={(e) => setManualItem((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Nama Produk"
                      className="col-span-2 h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={manualItem.size}
                      onChange={(e) => setManualItem((p) => ({ ...p, size: e.target.value }))}
                      placeholder="Size"
                      className="h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={manualItem.qty}
                      onChange={(e) => setManualItem((p) => ({ ...p, qty: e.target.value }))}
                      placeholder="Qty"
                      className="h-9 px-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualItem}
                      className="h-9 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                    >
                      Tambah
                    </button>
                  </div>
                )}

                {catalogGroups.length > 0 && (
                  <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {catalogGroups.slice(0, 20).map((grp) => (
                      <div key={grp.productName} className="p-2.5 flex flex-col gap-1.5">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {grp.productName}{' '}
                          <span className="font-normal text-[11px] text-slate-400">· {grp.category}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {grp.variants.map((v) => {
                            const inCart = draftItems.find((d) => d.sku.toUpperCase() === v.sku.toUpperCase());
                            return (
                              <button
                                key={v.sku}
                                type="button"
                                onClick={() => handleAddVariant(v)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                                  inCart
                                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-700 dark:text-indigo-300'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                                }`}
                              >
                                <span>{v.size}</span>
                                <span className="font-mono text-[10px] text-slate-400">{v.sku}</span>
                                {inCart ? (
                                  <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-300">
                                    ({inCart.qty})
                                  </span>
                                ) : (
                                  <Plus className="w-3 h-3" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Selected Queue */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                    Daftar Barcode Diminta ({draftItems.length} SKU · {draftTotalQty} stiker)
                  </span>
                  {draftItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraftItems([])}
                      className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>

                {draftItems.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                    Klik varian ukuran produk di hasil pencarian di atas untuk menambahkan ke daftar.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                    {draftItems.map((it) => (
                      <div key={it.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {it.nama_produk}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {it.sku} · Size {it.size}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleUpdateDraftQty(it.id, it.qty - 1)}
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={it.qty}
                            onChange={(e) => handleUpdateDraftQty(it.id, Number(e.target.value))}
                            className="w-14 h-7 text-center text-xs font-mono font-bold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateDraftQty(it.id, it.qty + 1)}
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftItem(it.id)}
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

              {isStoreUser && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyViaChat}
                    onChange={(e) => setNotifyViaChat(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Kirim ringkasan permintaan langsung ke Live Chat Warehouse</span>
                </label>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="h-9 px-3.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
                <span>Kirim Permintaan ({draftTotalQty} stiker)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Warehouse Shipping Schedule Modal */}
      {scheduleModalRec && (
        <div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600" />
                <span>Jadwal Kirim Barcode ke Store</span>
              </h4>
              <button
                type="button"
                onClick={() => setScheduleModalRec(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{scheduleModalRec.request_no}</span> ·{' '}
              {scheduleModalRec.store_name} ({scheduleModalRec.total_qty} stiker)
            </p>
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Pengiriman ke Store
                </label>
                <input
                  type="date"
                  value={scheduleDateInput}
                  onChange={(e) => setScheduleDateInput(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Pengiriman
                </label>
                <input
                  type="text"
                  value={scheduleNoteInput}
                  onChange={(e) => setScheduleNoteInput(e.target.value)}
                  placeholder="Mis. Ikut kurir internal pengiriman rutin Selasa"
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScheduleModalRec(null)}
                className="h-9 px-3 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSaveShippingSchedule()}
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
