import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileSpreadsheet,
  Loader2,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  Save,
  ScanLine,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../../types';
import {
  StoreSjCheckItem,
  StoreSjCheckRecord,
  buildStoreSjDiscrepancyMessage,
  computeStoreSjTotals,
  deleteStoreSjCheck,
  doesRecordBelongToStoreSession,
  fetchStoreSjChecks,
  parseStoreSjFile,
  resolveStoreUsernameHint,
  saveStoreSjCheck,
  sendDirectChatToWarehouse,
} from '../../../services/storeServicesHubService';
import { DEFAULT_OUTLETS, getFullStoreName } from '../../../services/gasManualShipment';
import { getStoreCode } from '../../../utils/transactionGenerator';
import { compressImage } from '../../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../../services/gdriveUpload';
import { lookupProductBySku } from '../../../utils/productLookup';
import { playErrorBeep, playSuccessBeep } from '../../../services/audio';
import { getUserPersonName } from '../../../utils/userResolver';
import { PhotoLightboxModal } from '../PhotoLightboxModal';
import {
  ImportProcessingOverlay,
  ImportProcessingState,
  yieldForPaint,
} from '../../common/ImportProcessingOverlay';

interface StoreSjCheckSectionProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  isStoreUser: boolean;
  userAssignedStore: string;
  userIsAdmin: boolean;
  focusedQuery?: string;
  focusToken?: number;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const StoreSjCheckSection: React.FC<StoreSjCheckSectionProps> = ({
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
  const [records, setRecords] = useState<StoreSjCheckRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProcessingState | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [sendingChatId, setSendingChatId] = useState<string | null>(null);

  const [activeRecord, setActiveRecord] = useState<StoreSjCheckRecord | null>(null);
  const [scanInput, setScanInput] = useState('');
  const [searchList, setSearchList] = useState('');
  const deferredSearchList = useDeferredValue(searchList);
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [selectedImportStore, setSelectedImportStore] = useState<string>(
    userAssignedStore || getFullStoreName(session?.store_name || session?.store_code || '') || DEFAULT_OUTLETS[0]?.nama || ''
  );
  const [lightboxPhotos, setLightboxPhotos] = useState<{ urls: string[]; index: number } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const { items } = await fetchStoreSjChecks(force);
      setRecords(items);
    } catch {
      onShowToast('Gagal memuat daftar pengecekan surat jalan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (userAssignedStore) setSelectedImportStore(userAssignedStore);
  }, [userAssignedStore]);

  useEffect(() => {
    if (focusedQuery && focusedQuery.trim()) {
      setActiveRecord(null);
      setStoreFilter('ALL');
      setSearchList(focusedQuery.trim());
    }
  }, [focusedQuery, focusToken]);

  // STRICT PRIVATE ISOLATION: Store A tidak pernah bisa melihat file pengecekan Store B
  const scopedRecords = useMemo(() => {
    return records.filter((r) => {
      if (isStoreUser && !userIsAdmin) {
        if (!doesRecordBelongToStoreSession(r, session, userAssignedStore)) return false;
      }
      if (storeFilter !== 'ALL' && r.store_name !== storeFilter) return false;
      if (deferredSearchList.trim()) {
        const q = deferredSearchList.trim().toLowerCase();
        const hay = [r.no_sj, r.store_name, r.source_name, r.destination_name, r.pic_store, r.notes]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, isStoreUser, userIsAdmin, session, userAssignedStore, storeFilter, deferredSearchList]);

  const availableStores = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.store_name) set.add(r.store_name);
    });
    return Array.from(set).sort();
  }, [records]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const myStore = (
      isStoreUser && userAssignedStore
        ? userAssignedStore
        : selectedImportStore || session?.store_name || 'Store'
    ).trim();

    setSaving(true);
    setImportProgress({
      title: 'Mengimpor Surat Jalan Store',
      stage: 'Menyiapkan & membaca file...',
      fileName: files.length === 1 ? files[0].name : `${files.length} file dipilih`,
      step: 1,
      totalSteps: 3,
    });
    await yieldForPaint();
    try {
      const created: StoreSjCheckRecord[] = [];
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        setImportProgress({
          title: 'Mengimpor Surat Jalan Store',
          stage:
            files.length > 1
              ? `Membaca file ${idx + 1} dari ${files.length}...`
              : 'Membaca & memvalidasi isi Surat Jalan...',
          fileName: file.name,
          step: 2,
          totalSteps: 3,
        });
        await yieldForPaint();
        const groups = await parseStoreSjFile(file, productCatalog);
        for (let gIdx = 0; gIdx < groups.length; gIdx++) {
          const g = groups[gIdx];
          setImportProgress({
            title: 'Mengimpor Surat Jalan Store',
            stage: `Menyimpan dokumen ${g.no_sj} (${gIdx + 1}/${groups.length})...`,
            fileName: g.file_name || file.name,
            step: 3,
            totalSteps: 3,
          });
          const totals = computeStoreSjTotals(g.items);
          const nowIso = new Date().toISOString();
          const rec: StoreSjCheckRecord = {
            id: `ssj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            no_sj: g.no_sj,
            tanggal_sj: g.tanggal_sj,
            store_name: getFullStoreName(myStore) || myStore,
            store_code: getStoreCode(myStore) || '',
            source_name: g.source_name,
            destination_name: g.destination_name || myStore,
            pic_store: session?.name || getUserPersonName(session?.username || '') || session?.username || '',
            created_by_username: session?.username || '',
            status: 'draft',
            file_name: g.file_name,
            items: g.items,
            photo_urls: [],
            ...totals,
            notes: '',
            created_at: nowIso,
            updated_at: nowIso,
          };
          await saveStoreSjCheck(rec);
          created.push(rec);
        }
      }

      if (created.length > 0) {
        setRecords((prev) => [...created, ...prev]);
        setActiveRecord(created[0]);
        onShowToast(
          `${created.length} dokumen Surat Jalan berhasil diimpor dan bersifat private untuk ${getFullStoreName(myStore) || myStore}.`,
          'success'
        );
      } else {
        onShowToast('Tidak ada data Surat Jalan yang terbaca dari file.', 'warning');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal membaca file CSV/Excel Surat Jalan.', 'error');
    } finally {
      setSaving(false);
      setImportProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleScanSku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecord) return;
    const raw = scanInput.trim().toUpperCase();
    if (!raw) return;

    const existingIdx = activeRecord.items.findIndex((it) => it.sku.toUpperCase() === raw);
    let nextItems: StoreSjCheckItem[];
    if (existingIdx >= 0) {
      nextItems = activeRecord.items.map((it, idx) =>
        idx === existingIdx ? { ...it, qty_fisik: (Number(it.qty_fisik) || 0) + 1 } : it
      );
      playSuccessBeep();
    } else {
      const cat = lookupProductBySku(raw, productCatalog);
      nextItems = [
        {
          sku: raw,
          nama_produk: String((cat?.found && cat.nama_produk) || raw),
          size: String((cat?.found && cat.size) || '').trim() || undefined,
          qty_sj: 0,
          qty_fisik: 1,
          is_extra: true,
        },
        ...activeRecord.items,
      ];
      playErrorBeep();
      onShowToast(`SKU ${raw} tidak ada di SJ, dicatat sebagai item Ekstra (+1).`, 'warning');
    }

    const totals = computeStoreSjTotals(nextItems);
    setActiveRecord({ ...activeRecord, items: nextItems, ...totals });
    setScanInput('');
  };

  const handleUpdateQtyFisik = (sku: string, nextQty: number) => {
    if (!activeRecord) return;
    const clean = Math.max(0, Math.round(nextQty) || 0);
    const nextItems = activeRecord.items.map((it) =>
      it.sku === sku ? { ...it, qty_fisik: clean } : it
    );
    const totals = computeStoreSjTotals(nextItems);
    setActiveRecord({ ...activeRecord, items: nextItems, ...totals });
  };

  const handleSetAllMatch = () => {
    if (!activeRecord) return;
    const nextItems = activeRecord.items.map((it) =>
      it.is_extra ? it : { ...it, qty_fisik: it.qty_sj }
    );
    const totals = computeStoreSjTotals(nextItems);
    setActiveRecord({ ...activeRecord, items: nextItems, ...totals });
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeRecord) return;
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        // Kompresi kualitas sedang (1440px, quality 0.78) agar teks pada foto SJ / hangtag tetap tajam & mudah dibaca
        const compressed = await compressImage(f, 1440, 0.78);
        const safeNoSj = activeRecord.no_sj.replace(/[^a-zA-Z0-9_-]/g, '_');
        const ext = compressed.format === 'image/webp' ? 'webp' : 'jpg';
        const fname = `StoreSJ_${activeRecord.store_code || 'STR'}_${safeNoSj}_${Date.now()}_${i + 1}.${ext}`;
        const res = await uploadImageToGdrive(compressed.dataUrl, fname, 'Store_Cek_SJ');
        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          onShowToast(res.error || `Gagal unggah foto ${f.name} ke Google Drive.`, 'error');
        }
      }

      if (uploadedUrls.length > 0) {
        const updated: StoreSjCheckRecord = {
          ...activeRecord,
          photo_urls: [...(activeRecord.photo_urls || []), ...uploadedUrls],
          updated_at: new Date().toISOString(),
        };
        setActiveRecord(updated);
        await saveStoreSjCheck(updated);
        setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        onShowToast(`${uploadedUrls.length} foto dokumentasi tersimpan ke Google Drive.`, 'success');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memproses foto dokumentasi.', 'error');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async (urlToRemove: string) => {
    if (!activeRecord) return;
    const prevRecord = activeRecord;
    const updated: StoreSjCheckRecord = {
      ...activeRecord,
      photo_urls: (activeRecord.photo_urls || []).filter((u) => u !== urlToRemove),
      updated_at: new Date().toISOString(),
    };
    setActiveRecord(updated);
    try {
      await saveStoreSjCheck(updated);
      setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch {
      setActiveRecord(prevRecord);
      onShowToast('Gagal menghapus foto dari dokumen SJ.', 'error');
    }
  };

  const handleSaveActiveRecord = async (markStatus?: StoreSjCheckRecord['status']) => {
    if (!activeRecord) return;
    setSaving(true);
    try {
      const totals = computeStoreSjTotals(activeRecord.items);
      const updated: StoreSjCheckRecord = {
        ...activeRecord,
        ...totals,
        status: markStatus || activeRecord.status,
        updated_at: new Date().toISOString(),
      };
      await saveStoreSjCheck(updated);
      setActiveRecord(updated);
      setRecords((prev) => {
        const exists = prev.some((r) => r.id === updated.id);
        return exists ? prev.map((r) => (r.id === updated.id ? updated : r)) : [updated, ...prev];
      });
      onShowToast(`Pengecekan SJ ${updated.no_sj} berhasil disimpan.`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan pengecekan SJ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyWaSelisih = async (rec: StoreSjCheckRecord) => {
    const msg = buildStoreSjDiscrepancyMessage(rec);
    try {
      await navigator.clipboard.writeText(msg);
      onShowToast('Laporan selisih SJ disalin ke clipboard (siap tempel ke WhatsApp).', 'success');
    } catch {
      onShowToast('Gagal menyalin otomatis. Pastikan izin clipboard aktif.', 'warning');
    }
  };

  const handleSendDirectLiveChat = async (rec: StoreSjCheckRecord) => {
    if (sendingChatId) return;
    setSendingChatId(rec.id);
    try {
      const msg = buildStoreSjDiscrepancyMessage(rec);
      const firstPhoto = (rec.photo_urls || []).find((u) => u && !u.startsWith('data:'));

      const isSelfWarehouse = (session?.username || '').trim().toLowerCase() === 'warehouse';
      const targetUser = isSelfWarehouse
        ? rec.created_by_username || resolveStoreUsernameHint(rec.store_code || rec.store_name)
        : 'warehouse';
      const targetDisplay = isSelfWarehouse ? rec.store_name : 'Warehouse Pusat';

      const res = await sendDirectChatToWarehouse({
        session,
        text: msg,
        attachmentUrl: firstPhoto,
        contextTags: [{ type: 'SJ', code: rec.no_sj }],
        targetUsernameOverride: targetUser,
        targetDisplayNameOverride: targetDisplay,
        openChatPanel: true,
      });

      if (!res.success) {
        onShowToast(res.error || 'Gagal mengirim ke Live Chat.', 'error');
        return;
      }

      const updated: StoreSjCheckRecord = {
        ...rec,
        status: 'dilaporkan',
        shared_chat_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await saveStoreSjCheck(updated);
      setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (activeRecord?.id === updated.id) setActiveRecord(updated);
      onShowToast(`Laporan SJ ${rec.no_sj} terkirim ke Live Chat langsung ${targetDisplay}.`, 'success');
    } finally {
      setSendingChatId(null);
    }
  };

  const handleDelete = async (rec: StoreSjCheckRecord) => {
    try {
      await deleteStoreSjCheck(rec.id);
      setRecords((prev) => prev.filter((r) => r.id !== rec.id));
      if (activeRecord?.id === rec.id) setActiveRecord(null);
      setConfirmDeleteId(null);
      onShowToast(`Pengecekan SJ ${rec.no_sj} dihapus.`, 'info');
    } catch {
      onShowToast('Gagal menghapus data pengecekan SJ.', 'error');
    }
  };

  return (
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="min-w-[220px] flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                Pengecekan Surat Jalan Store
              </h3>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                <Lock className="w-3 h-3" />
                Private per Store
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {scopedRecords.length} dokumen SJ · Import CSV/Excel, cek fisik, foto Google Drive, & share selisih ke WA / Live Chat langsung Warehouse
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {isWarehouseSide && (
              <select
                value={selectedImportStore}
                onChange={(e) => setSelectedImportStore(e.target.value)}
                className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                title="Store pemilik file SJ yang diimpor"
              >
                {DEFAULT_OUTLETS.map((o) => (
                  <option key={o.nama} value={o.nama}>
                    {o.nama}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={loading}
              className="h-9 px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              multiple
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving}
              className="h-9 px-3.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{saving ? 'Mengimpor...' : 'Import SJ (CSV / Excel)'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Active Workspace Detail */}
      {activeRecord ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="min-w-[220px] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveRecord(null)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  ← Kembali ke Daftar
                </button>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                  {activeRecord.no_sj}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 tabular-nums">
                <span className="font-semibold text-slate-700 dark:text-slate-200">{activeRecord.store_name}</span>
                <span>· {activeRecord.source_name} → {activeRecord.destination_name}</span>
                {activeRecord.tanggal_sj && <span>· Tgl SJ: {activeRecord.tanggal_sj}</span>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSetAllMatch}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Sesuaikan Semua
              </button>
              <button
                type="button"
                onClick={() => void handleCopyWaSelisih(activeRecord)}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Selisih WA</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSendDirectLiveChat(activeRecord)}
                disabled={sendingChatId === activeRecord.id}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Kirim langsung via Direct Live Chat 1-on-1 ke akun Warehouse (tanpa grup)"
              >
                {sendingChatId === activeRecord.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5" />
                )}
                <span>Chat Langsung Warehouse</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveActiveRecord('selesai')}
                disabled={saving}
                className="h-8 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Simpan</span>
              </button>
            </div>
          </div>

          {/* Summary Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Total Qty SJ</div>
              <div className="text-base font-extrabold font-mono text-slate-900 dark:text-white">
                {activeRecord.total_qty_sj}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Qty Fisik Dicek</div>
              <div className="text-base font-extrabold font-mono text-slate-900 dark:text-white">
                {activeRecord.total_qty_fisik}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60">
              <div className="text-[10px] text-rose-700 dark:text-rose-300">Selisih Kurang</div>
              <div className="text-base font-extrabold font-mono text-rose-700 dark:text-rose-300">
                -{activeRecord.total_kurang}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60">
              <div className="text-[10px] text-amber-800 dark:text-amber-300">Selisih Lebih / Ekstra</div>
              <div className="text-base font-extrabold font-mono text-amber-800 dark:text-amber-300">
                +{activeRecord.total_lebih}
              </div>
            </div>
          </div>

          {/* Scan Bar + Notes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <form onSubmit={handleScanSku} className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <ScanLine className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Scan barcode atau ketik SKU lalu Enter (+1 fisik)"
                  className="w-full h-9 pl-8 pr-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3 rounded-lg text-xs font-bold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                +1 Scan
              </button>
            </form>

            <input
              type="text"
              value={activeRecord.notes}
              onChange={(e) => setActiveRecord({ ...activeRecord, notes: e.target.value })}
              placeholder="Catatan pengecekan SJ / keterangan selisih..."
              className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {/* Photo Documentation (Google Drive, Medium Readable Quality) */}
          <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Dokumentasi Foto Surat Jalan / Fisik ({(activeRecord.photo_urls || []).length} foto)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Disimpan di Google Drive dengan kompresi kualitas sedang agar teks tetap jelas terbaca.
                </div>
              </div>
              <div>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleUploadPhotos(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={uploadingPhoto}
                  className="h-8 px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingPhoto ? 'Mengunggah...' : 'Tambah Foto'}</span>
                </button>
              </div>
            </div>

            {(activeRecord.photo_urls || []).length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {activeRecord.photo_urls.map((url, idx) => (
                  <div
                    key={`${url}_${idx}`}
                    className="relative group w-20 h-20 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <img
                      src={url}
                      alt={`Dokumentasi SJ ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover cursor-pointer"
                      onClick={() => setLightboxPhotos({ urls: activeRecord.photo_urls, index: idx })}
                    />
                    <button
                      type="button"
                      onClick={() => void handleRemovePhoto(url)}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-950/75 text-white flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                      title="Hapus foto"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Items: Native Mobile Touch List (< md) + Desktop Table (>= md) */}
          <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {activeRecord.items.map((it) => {
              const diff = (Number(it.qty_fisik) || 0) - (Number(it.qty_sj) || 0);
              const diffClass =
                diff === 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : diff < 0
                  ? 'text-rose-700 dark:text-rose-400 font-extrabold'
                  : 'text-amber-700 dark:text-amber-400 font-extrabold';
              return (
                <div key={it.sku} className="p-3 bg-white dark:bg-slate-900 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {it.nama_produk}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        <span>{it.sku}</span>
                        <span>· Size {it.size || '-'}</span>
                        {it.is_extra && (
                          <span className="font-sans font-bold text-amber-700 dark:text-amber-400">· Ekstra</span>
                        )}
                      </div>
                    </div>
                    <span className={`shrink-0 font-mono text-xs tabular-nums ${diffClass}`}>
                      {diff === 0 ? 'Sesuai' : diff > 0 ? `+${diff}` : String(diff)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Qty SJ: <strong className="font-mono text-slate-800 dark:text-slate-100">{it.qty_sj}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateQtyFisik(it.sku, (it.qty_fisik || 0) - 1)}
                        className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 cursor-pointer"
                        aria-label="Kurangi qty fisik"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={it.qty_fisik}
                        onChange={(e) => handleUpdateQtyFisik(it.sku, Number(e.target.value))}
                        className="w-14 h-9 text-center font-mono font-bold text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateQtyFisik(it.sku, (it.qty_fisik || 0) + 1)}
                        className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 cursor-pointer"
                        aria-label="Tambah qty fisik"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3">SKU</th>
                  <th className="py-2 pr-3">Nama Produk</th>
                  <th className="py-2 pr-3 text-center">Size</th>
                  <th className="py-2 pr-3 text-right">Qty SJ</th>
                  <th className="py-2 pr-3 text-center">Qty Fisik</th>
                  <th className="py-2 text-right">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {activeRecord.items.map((it) => {
                  const diff = (Number(it.qty_fisik) || 0) - (Number(it.qty_sj) || 0);
                  const diffClass =
                    diff === 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : diff < 0
                      ? 'text-rose-700 dark:text-rose-400 font-extrabold'
                      : 'text-amber-700 dark:text-amber-400 font-extrabold';
                  return (
                    <tr key={it.sku} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {it.sku}
                        {it.is_extra && (
                          <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                            Ekstra
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-100">
                        {it.nama_produk}
                      </td>
                      <td className="py-2 pr-3 text-center text-slate-600 dark:text-slate-300">
                        {it.size || '-'}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                        {it.qty_sj}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateQtyFisik(it.sku, (it.qty_fisik || 0) - 1)}
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            value={it.qty_fisik}
                            onChange={(e) => handleUpdateQtyFisik(it.sku, Number(e.target.value))}
                            className="w-14 h-7 text-center font-mono font-bold text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateQtyFisik(it.sku, (it.qty_fisik || 0) + 1)}
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className={`py-2 text-right font-mono tabular-nums whitespace-nowrap ${diffClass}`}>
                        {diff === 0 ? 'Sesuai' : diff > 0 ? `+${diff}` : String(diff)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* List of Private SJ Check Documents */
        <div className="space-y-2.5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchList}
                onChange={(e) => setSearchList(e.target.value)}
                placeholder="Cari No. SJ, asal, tujuan, atau PIC..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-900 dark:text-white"
              />
            </div>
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

          {loading && scopedRecords.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
              Memuat dokumen pengecekan SJ...
            </div>
          ) : scopedRecords.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
              <FileSpreadsheet className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Belum ada file pengecekan Surat Jalan
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Impor file Surat Jalan (CSV / Excel) untuk mulai menghitung fisik barang diterima. Dokumen Anda bersifat private dan tidak terlihat oleh Store lain.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {scopedRecords.map((rec) => {
                const hasDiff = rec.total_kurang > 0 || rec.total_lebih > 0;
                return (
                  <div
                    key={rec.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-[220px] flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                          {rec.no_sj}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            rec.status === 'dilaporkan'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                              : hasDiff
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                          }`}
                        >
                          {rec.status === 'dilaporkan'
                            ? 'Dilaporkan ke WH'
                            : hasDiff
                            ? `Selisih (-${rec.total_kurang} / +${rec.total_lebih})`
                            : 'Sesuai'}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{rec.store_name}</span> ·{' '}
                        {rec.source_name} → {rec.destination_name} · SJ {rec.total_qty_sj} / Fisik {rec.total_qty_fisik} pcs
                        {(rec.photo_urls || []).length > 0 ? ` · ${rec.photo_urls.length} foto` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveRecord(rec)}
                        className="h-8 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Buka Cek</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyWaSelisih(rec)}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        title="Salin ringkasan selisih untuk WhatsApp"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin WA</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendDirectLiveChat(rec)}
                        disabled={sendingChatId === rec.id}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        title="Kirim langsung via Live Chat ke akun Warehouse"
                      >
                        {sendingChatId === rec.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <MessageSquare className="w-3.5 h-3.5" />
                        )}
                        <span>Chat WH</span>
                      </button>
                      {confirmDeleteId === rec.id ? (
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
                          title="Hapus pengecekan SJ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {lightboxPhotos && (
        <PhotoLightboxModal
          photoUrl={lightboxPhotos.urls[lightboxPhotos.index] || lightboxPhotos.urls[0] || null}
          photos={lightboxPhotos.urls}
          title="Dokumentasi Foto Surat Jalan Store"
          onClose={() => setLightboxPhotos(null)}
        />
      )}
      <ImportProcessingOverlay state={importProgress} />
    </div>
  );
};
