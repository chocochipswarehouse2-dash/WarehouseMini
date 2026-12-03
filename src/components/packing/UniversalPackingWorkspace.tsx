import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  ScanBarcode,
  ScanLine,
  Camera,
  X,
  CheckCircle2,
  AlertTriangle,
  PackageOpen,
  History,
  Printer,
  Copy,
  Download,
  RefreshCw,
  Search,
  Clock,
  Table2,
  LayoutGrid,
  Upload,
  Plus,
  Minus,
  Eye,
  Trash2,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { UserSession, ProductItem } from '../../types';
import { playSuccessBeep, playErrorBeep } from '../../services/audio';
import { getUserPersonName } from '../../utils/userResolver';
import { isSuperadmin } from '../../services/permissions';
import { CameraScanner } from '../CameraScanner';
import { compressImage } from '../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import {
  UniversalOrderRecord,
  UniversalOrderSource,
  UniversalPackingExpectedItem,
  UniversalPackingScanLog,
  UniversalPackingRecord,
  UNIVERSAL_SOURCE_LABELS,
  UNIVERSAL_PACKING_HANDOVER_SQL,
  lookupUniversalOrderByCode,
  validateOrderForPacking,
  findExistingPackingByCode,
  createInitialPackingItems,
  applyPackingSkuScan,
  saveUniversalPackingRecord,
  fetchUniversalPackingRecords,
  deleteUniversalPackingRecord,
  getUniversalPackingMode,
} from '../../services/universalFulfilmentScanService';
import {
  formatTimeId,
  formatDateTimeId,
  formatDurationSec,
  printUniversalPackingAppealReport,
  buildMarketplaceAppealText,
  exportPackingRecordsToCsv,
} from '../../utils/universalFulfilmentPrint';

export interface UniversalPackingWorkspaceProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  defaultSubTab?: 'station' | 'rekap';
}

const STATION_STORAGE_KEY = 'wms_packing_station_name';

export const UniversalPackingWorkspace: React.FC<UniversalPackingWorkspaceProps> = ({
  session = null,
  productCatalog = [],
  onShowToast = () => {},
  defaultSubTab = 'station',
}) => {
  const actorName = getUserPersonName(
    session?.username || session?.name,
    session?.name || session?.username || 'Admin'
  );
  const userIsAdmin = isSuperadmin(session);

  const [subTab, setSubTab] = useState<'station' | 'rekap'>(defaultSubTab);
  const [stationName, setStationName] = useState<string>(() => {
    try {
      return localStorage.getItem(STATION_STORAGE_KEY) || 'Meja Packing 1';
    } catch {
      return 'Meja Packing 1';
    }
  });

  // Active Station State
  const [orderInput, setOrderInput] = useState('');
  const [skuInput, setSkuInput] = useState('');
  const [isLookingUpOrder, setIsLookingUpOrder] = useState(false);
  const [isSavingPacking, setIsSavingPacking] = useState(false);
  const [showCamera, setShowCamera] = useState(false);

  const [activeOrder, setActiveOrder] = useState<UniversalOrderRecord | null>(null);
  const [startedAt, setStartedAt] = useState<string>('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [expectedItems, setExpectedItems] = useState<UniversalPackingExpectedItem[]>([]);
  const [scannedLogs, setScannedLogs] = useState<UniversalPackingScanLog[]>([]);
  const [wrongScanCount, setWrongScanCount] = useState(0);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [packingNotes, setPackingNotes] = useState('');

  const [duplicateAlert, setDuplicateAlert] = useState<{
    order: UniversalOrderRecord;
    previous: UniversalPackingRecord;
  } | null>(null);
  const [ambiguousOrders, setAmbiguousOrders] = useState<{
    code: string;
    list: UniversalOrderRecord[];
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; msg: string } | null>(null);
  const [lastSavedRecord, setLastSavedRecord] = useState<UniversalPackingRecord | null>(null);

  // Rekap & Bukti Banding State
  const [records, setRecords] = useState<UniversalPackingRecord[]>([]);
  const [loadingRekap, setLoadingRekap] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'card' : 'table'
  );
  const [filterDate, setFilterDate] = useState('');
  const [filterSource, setFilterSource] = useState<'all' | UniversalOrderSource>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'sesuai' | 'sebagian' | 'kendala'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<UniversalPackingRecord | null>(null);

  const orderInputRef = useRef<HTMLInputElement>(null);
  const skuInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STATION_STORAGE_KEY, stationName);
    } catch {}
  }, [stationName]);

  // Live timer while order is active
  useEffect(() => {
    if (!activeOrder || !startedAt) {
      setElapsedSec(0);
      return;
    }
    const updateTick = () => {
      const diff = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000));
      setElapsedSec(diff);
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [activeOrder, startedAt]);

  // Focus appropriate input
  useEffect(() => {
    if (subTab !== 'station' || showCamera) return;
    if (activeOrder) {
      setTimeout(() => skuInputRef.current?.focus(), 60);
    } else {
      setTimeout(() => orderInputRef.current?.focus(), 60);
    }
  }, [subTab, activeOrder, showCamera]);

  const loadRekapRecords = useCallback(
    async (forceRefresh = false) => {
      setLoadingRekap(true);
      try {
        const list = await fetchUniversalPackingRecords(forceRefresh);
        setRecords(list);
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal memuat rekap scan packing', 'error');
      } finally {
        setLoadingRekap(false);
      }
    },
    [onShowToast]
  );

  useEffect(() => {
    if (subTab === 'rekap') {
      loadRekapRecords(false);
    }
  }, [subTab, loadRekapRecords]);

  const activateOrderForPacking = useCallback((order: UniversalOrderRecord, warningMsg?: string) => {
    const nowIso = new Date().toISOString();
    setActiveOrder(order);
    setStartedAt(nowIso);
    setExpectedItems(createInitialPackingItems(order));
    setScannedLogs([]);
    setWrongScanCount(0);
    setPhotoUrls([]);
    setPackingNotes('');
    setDuplicateAlert(null);
    setAmbiguousOrders(null);
    setLastSavedRecord(null);
    playSuccessBeep();
    setFeedback({
      type: warningMsg ? 'warn' : 'ok',
      msg:
        warningMsg ||
        `Pesanan ${order.order_no} (${order.source_label}) siap di-packing. Lanjutkan scan barcode SKU produk.`,
    });
  }, []);

  const handleLookupOrder = useCallback(
    async (rawCode: string) => {
      const clean = String(rawCode || '').trim();
      if (!clean || isLookingUpOrder) return;
      setIsLookingUpOrder(true);
      setDuplicateAlert(null);
      setAmbiguousOrders(null);

      try {
        const { bestMatch, candidates } = await lookupUniversalOrderByCode(clean, {
          productCatalog,
        });

        if (!bestMatch) {
          playErrorBeep();
          setFeedback({
            type: 'err',
            msg: `Resi / No. Pesanan "${clean}" tidak ditemukan di semua data pesanan WMS.`,
          });
          return;
        }

        const activeDiffSources = candidates.filter((c) => {
          const st = String(c.current_status || '').toLowerCase();
          return st !== 'cancelled' && st !== 'batal' && st !== 'returned' && st !== 'hold';
        });
        if (activeDiffSources.length > 1) {
          const uniqSrc = new Set(activeDiffSources.map((c) => c.source));
          if (uniqSrc.size > 1 && activeDiffSources[0].tracking_no !== clean.toUpperCase()) {
            setAmbiguousOrders({ code: clean, list: activeDiffSources });
            setFeedback({
              type: 'warn',
              msg: `Ada ${activeDiffSources.length} pesanan cocok untuk "${clean}". Pilih salah satu.`,
            });
            return;
          }
        }

        const check = validateOrderForPacking(bestMatch);
        if (!check.allowed) {
          playErrorBeep();
          setFeedback({ type: 'err', msg: check.reason || `Pesanan ${bestMatch.order_no} dibatalkan / On Hold.` });
          return;
        }

        const existing = await findExistingPackingByCode(bestMatch.order_no, bestMatch.tracking_no);
        if (existing) {
          playErrorBeep();
          setDuplicateAlert({ order: bestMatch, previous: existing });
          setFeedback({
            type: 'warn',
            msg: `Perhatian: Pesanan ${bestMatch.order_no} sudah pernah di-packing pada ${formatDateTimeId(
              existing.completed_at
            )} oleh ${existing.operator_name}.`,
          });
          return;
        }

        activateOrderForPacking(bestMatch, check.warning);
      } catch (err: any) {
        playErrorBeep();
        setFeedback({ type: 'err', msg: err?.message || 'Gagal memeriksa pesanan.' });
      } finally {
        setIsLookingUpOrder(false);
      }
    },
    [isLookingUpOrder, productCatalog, activateOrderForPacking]
  );

  const handleScanSku = useCallback(
    (rawBarcode: string) => {
      if (!activeOrder) return;
      const nowIso = new Date().toISOString();
      const result = applyPackingSkuScan(expectedItems, rawBarcode);
      if (!result.cleanCode) return;

      const seq = scannedLogs.length + 1;
      if (result.status === 'ok' && result.matchedItem) {
        playSuccessBeep();
        setExpectedItems(result.updatedItems);
        setScannedLogs((prev) => [
          {
            seq,
            sku: result.matchedItem!.sku,
            raw_code: result.cleanCode,
            nama_produk: result.matchedItem!.nama_produk,
            size: result.matchedItem!.size,
            scanned_at: nowIso,
            result: 'ok',
          },
          ...prev,
        ]);
        setFeedback({
          type: 'ok',
          msg: `[${formatTimeId(nowIso)}] Cocok: ${result.matchedItem.nama_produk} (${result.matchedItem.size}) — ${result.matchedItem.scanned_qty}/${result.matchedItem.expected_qty}`,
        });
      } else if (result.status === 'over_qty' && result.matchedItem) {
        playErrorBeep();
        setWrongScanCount((c) => c + 1);
        setScannedLogs((prev) => [
          {
            seq,
            sku: result.matchedItem!.sku,
            raw_code: result.cleanCode,
            nama_produk: result.matchedItem!.nama_produk,
            size: result.matchedItem!.size,
            scanned_at: nowIso,
            result: 'over_qty',
            note: 'Qty scan melebihi pesanan',
          },
          ...prev,
        ]);
        setFeedback({
          type: 'err',
          msg: `KELEBIHAN QTY: ${result.matchedItem.sku} (${result.matchedItem.nama_produk}) sudah terpenuhi ${result.matchedItem.expected_qty} pcs!`,
        });
      } else {
        playErrorBeep();
        setWrongScanCount((c) => c + 1);
        setScannedLogs((prev) => [
          {
            seq,
            sku: result.cleanCode,
            raw_code: result.cleanCode,
            nama_produk: 'Tidak terdaftar di pesanan ini',
            size: '-',
            scanned_at: nowIso,
            result: 'wrong_sku',
            note: 'SKU bukan bagian dari pesanan',
          },
          ...prev,
        ]);
        setFeedback({
          type: 'err',
          msg: `SALAH BARANG: Kode "${result.cleanCode}" TIDAK ada pada daftar item pesanan ${activeOrder.order_no}!`,
        });
      }
    },
    [activeOrder, expectedItems, scannedLogs.length]
  );

  const handleManualAdjustQty = (sku: string, delta: 1 | -1) => {
    const nowIso = new Date().toISOString();
    const target = expectedItems.find((it) => it.sku === sku);
    if (!target) return;
    const nextQty = Math.max(0, Math.min(target.expected_qty, target.scanned_qty + delta));
    if (nextQty === target.scanned_qty) return;

    setExpectedItems((prev) => prev.map((it) => (it.sku === sku ? { ...it, scanned_qty: nextQty } : it)));
    setScannedLogs((prev) => [
      {
        seq: prev.length + 1,
        sku: target.sku,
        raw_code: target.sku,
        nama_produk: target.nama_produk,
        size: target.size,
        scanned_at: nowIso,
        result: 'manual_adjust',
        note: delta > 0 ? 'Konfirmasi manual (+1)' : 'Koreksi manual (-1)',
      },
      ...prev,
    ]);
  };

  const handleToggleManualCheckItem = (sku: string) => {
    const nowIso = new Date().toISOString();
    const target = expectedItems.find((it) => it.sku === sku);
    if (!target) return;
    const nextChecked = !target.checked_manual;
    setExpectedItems((prev) =>
      prev.map((it) => (it.sku === sku ? { ...it, checked_manual: nextChecked } : it))
    );
    setScannedLogs((prev) => [
      {
        seq: prev.length + 1,
        sku: target.sku,
        raw_code: target.sku,
        nama_produk: target.nama_produk,
        size: target.size,
        scanned_at: nowIso,
        result: 'manual_adjust',
        note: nextChecked ? 'Bonus/kemasan dicek manual' : 'Batal cek kemasan',
      },
      ...prev,
    ]);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !activeOrder) return;
    setUploadingPhoto(true);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, 4)) {
        const compressed = await compressImage(file, 1024, 0.72);
        const res = await uploadImageToGdrive(
          compressed.dataUrl,
          `PACK_${activeOrder.order_no}_${Date.now()}.webp`,
          'Packing Evidence'
        );
        if (res.success && res.url) {
          uploaded.push(res.url);
        } else {
          onShowToast(res.error || 'Gagal mengunggah salah satu foto ke Google Drive', 'warning');
        }
      }
      if (uploaded.length > 0) {
        setPhotoUrls((prev) => [...prev, ...uploaded]);
        onShowToast(`${uploaded.length} foto bukti packing tersimpan di Google Drive`, 'success');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengunggah foto bukti packing', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const scanProgress = useMemo(() => {
    const scanOnly = expectedItems.filter((it) => it.check_mode !== 'manual_check');
    const expected = scanOnly.reduce((s, it) => s + it.expected_qty, 0);
    const scanned = scanOnly.reduce((s, it) => s + Math.min(it.expected_qty, it.scanned_qty), 0);
    const isComplete = expected > 0 && scanned >= expected;
    return { expected, scanned, isComplete };
  }, [expectedItems]);

  const handleSavePacking = async (overrideStatus?: 'sesuai' | 'sebagian' | 'kendala') => {
    if (!activeOrder || isSavingPacking) return;
    if (!overrideStatus && !scanProgress.isComplete) {
      const confirmPartial = window.confirm(
        `Baru ${scanProgress.scanned} dari ${scanProgress.expected} pcs yang di-scan. Tetap simpan sebagai SEBAGIAN?`
      );
      if (!confirmPartial) return;
    }

    setIsSavingPacking(true);
    try {
      const saved = await saveUniversalPackingRecord({
        order: activeOrder,
        stationName,
        operatorName: actorName,
        operatorUsername: session?.username || '',
        startedAt,
        expectedItems,
        scannedLogs: [...scannedLogs].reverse(),
        wrongScanCount,
        photoUrls,
        notes: packingNotes,
        overrideStatus,
      });

      playSuccessBeep();
      setLastSavedRecord(saved);
      setActiveOrder(null);
      setExpectedItems([]);
      setScannedLogs([]);
      setWrongScanCount(0);
      setPhotoUrls([]);
      setPackingNotes('');
      setFeedback({
        type: saved.status === 'sesuai' ? 'ok' : 'warn',
        msg: `Tersimpan: ${saved.packing_no} (${saved.order_no} · ${saved.scanned_qty}/${saved.expected_qty} pcs · ${formatDurationSec(saved.duration_sec)}) oleh ${saved.operator_name}.`,
      });
      onShowToast(`Rekam packing ${saved.packing_no} tersimpan`, 'success');
      if (subTab === 'rekap') loadRekapRecords(false);
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || 'Gagal menyimpan data packing', 'error');
    } finally {
      setIsSavingPacking(false);
      setTimeout(() => orderInputRef.current?.focus(), 60);
    }
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (filterDate && !String(r.completed_at || '').startsWith(filterDate)) return false;
      if (filterSource !== 'all' && r.source_type !== filterSource) return false;
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      if (!q) return true;
      return (
        r.packing_no.toLowerCase().includes(q) ||
        r.order_no.toLowerCase().includes(q) ||
        r.tracking_no.toLowerCase().includes(q) ||
        r.operator_name.toLowerCase().includes(q) ||
        r.recipient_name.toLowerCase().includes(q) ||
        r.expected_items.some((it) => it.sku.toLowerCase().includes(q) || it.nama_produk.toLowerCase().includes(q))
      );
    });
  }, [records, filterDate, filterSource, filterStatus, searchQuery]);

  const packingMode = getUniversalPackingMode();

  return (
    <div className="space-y-3.5 text-xs">
      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setSubTab('station')}
            className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'station'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <PackageOpen className="w-3.5 h-3.5" />
            <span>Stasiun Scan Packing</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rekap')}
            className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'rekap'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Rekap Packing & Bukti Banding</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <span className="text-[11px] text-slate-500">Meja:</span>
            <input
              type="text"
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              className="w-28 bg-transparent font-bold text-xs text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            Petugas: <b>{actorName}</b>
          </div>
          {subTab === 'station' && (
            <button
              type="button"
              onClick={() => setShowCamera((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border font-bold flex items-center gap-1.5 cursor-pointer ${
                showCamera
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              {showCamera ? <X className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
              <span>{showCamera ? 'Tutup Kamera' : 'Kamera HP'}</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'station' ? (
        <div className="space-y-3">
          {showCamera && (
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-slate-50 dark:bg-slate-900/80 p-3">
              <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 mb-2">
                {activeOrder
                  ? `Mode Kamera Aktif: Scan Barcode SKU Produk untuk pesanan ${activeOrder.order_no}`
                  : 'Mode Kamera Aktif: Scan Barcode Resi / No. Pesanan / Label Paket'}
              </div>
              <CameraScanner
                id="universal-packing-cam-reader"
                autoStart={true}
                onScan={(code) => {
                  if (activeOrder) {
                    handleScanSku(code);
                  } else {
                    handleLookupOrder(code);
                  }
                }}
              />
            </div>
          )}

          {/* Feedback banner + quick appeal actions for last saved record */}
          {feedback && (
            <div
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : feedback.type === 'warn'
                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span className="font-semibold">{feedback.msg}</span>
              </div>
              {lastSavedRecord && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => printUniversalPackingAppealReport(lastSavedRecord)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Bukti Banding
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(buildMarketplaceAppealText(lastSavedRecord));
                      onShowToast('Teks bukti banding siap ditempel ke Seller Center', 'success');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin Teks Banding
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Ambiguous candidate selector */}
          {ambiguousOrders && (
            <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 space-y-2">
              <div className="font-bold">Pilih pesanan yang hendak di-packing:</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ambiguousOrders.list.map((cand) => (
                  <button
                    key={cand.uid}
                    type="button"
                    onClick={() => activateOrderForPacking(cand)}
                    className="p-2.5 rounded-lg border border-amber-300 bg-white dark:bg-slate-900 text-left hover:border-indigo-500 cursor-pointer"
                  >
                    <div className="font-bold text-indigo-600">{cand.source_label}</div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white">{cand.order_no}</div>
                    <div className="text-[11px] text-slate-500">
                      {cand.recipient_name} · {cand.items.length} baris SKU
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Duplicate packing guard banner */}
          {duplicateAlert && (
            <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-extrabold text-amber-900 dark:text-amber-200">
                  Pesanan {duplicateAlert.order.order_no} sudah pernah di-packing ({duplicateAlert.previous.packing_no})
                </div>
                <div className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                  Selesai pukul {formatDateTimeId(duplicateAlert.previous.completed_at)} oleh{' '}
                  <b>{duplicateAlert.previous.operator_name}</b> ({duplicateAlert.previous.scanned_qty}/
                  {duplicateAlert.previous.expected_qty} pcs).
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDetail(duplicateAlert.previous)}
                  className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white dark:bg-slate-900 font-bold text-xs cursor-pointer"
                >
                  Lihat Bukti Sebelumnya
                </button>
                <button
                  type="button"
                  onClick={() => activateOrderForPacking(duplicateAlert.order)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold text-xs cursor-pointer"
                >
                  Lanjut Packing Ulang
                </button>
              </div>
            </div>
          )}

          {/* STEP 1 vs STEP 2 */}
          {!activeOrder ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center mx-auto">
                <ScanBarcode className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div className="max-w-lg mx-auto">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  1. Scan Resi / No. Pesanan / Label Paket
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Otomatis menarik daftar item & qty dari Shopee, TikTok/Tokopedia, Website, WooCommerce, IG Live, Manual/Alter, hingga Retur Barang.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = orderInput.trim();
                  setOrderInput('');
                  if (v) handleLookupOrder(v);
                }}
                className="max-w-xl mx-auto flex flex-col sm:flex-row gap-2"
              >
                <div className="relative flex-1">
                  <ScanLine className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={orderInputRef}
                    type="text"
                    value={orderInput}
                    onChange={(e) => setOrderInput(e.target.value)}
                    disabled={isLookingUpOrder}
                    placeholder="Scan barcode resi atau no. pesanan lalu Enter..."
                    className="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-indigo-500/30 focus:border-indigo-600 bg-slate-50 dark:bg-slate-800 font-mono text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLookingUpOrder || !orderInput.trim()}
                  className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isLookingUpOrder ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>Buka Pesanan</span>
                </button>
              </form>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
              {/* Left: Order Metadata, Photo Proof, Notes */}
              <div className="space-y-3 lg:col-span-1">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                        {activeOrder.source_label}
                      </span>
                      <div className="font-mono text-base font-black text-slate-900 dark:text-white mt-1">
                        {activeOrder.order_no}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Resi: {activeOrder.tracking_no || '-'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveOrder(null);
                        setExpectedItems([]);
                        setScannedLogs([]);
                        setFeedback(null);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Ganti Paket
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                    <div>
                      <div className="text-slate-400">Ekspedisi</div>
                      <div className="font-bold text-slate-800 dark:text-slate-100">{activeOrder.courier_name}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Penerima</div>
                      <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {activeOrder.recipient_name || '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Mulai Scan</div>
                      <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                        {formatTimeId(startedAt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Durasi Berjalan</div>
                      <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {formatDurationSec(elapsedSec)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Foto Bukti Google Drive + Catatan */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-100">Foto Bukti & Catatan</span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingPhoto}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      {uploadingPhoto ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      <span>Unggah Foto</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                  </div>

                  {photoUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {photoUrls.map((url, idx) => (
                        <div key={url} className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                          <img src={url} alt={`Bukti ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute top-0.5 right-0.5 p-0.5 rounded bg-slate-950/75 text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={packingNotes}
                    onChange={(e) => setPackingNotes(e.target.value)}
                    placeholder="Catatan tambahan (misal kondisi kemasan, selisih stok, dsb)..."
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>

                {/* Scan Log Chronological */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                  <div className="flex items-center justify-between font-bold">
                    <span>Log Scan Sesi Ini ({scannedLogs.length})</span>
                    {wrongScanCount > 0 && (
                      <span className="text-[11px] font-bold text-rose-600">Salah Scan: {wrongScanCount}</span>
                    )}
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {scannedLogs.length === 0 ? (
                      <div className="py-4 text-center text-slate-400">Belum ada scan produk</div>
                    ) : (
                      scannedLogs.map((lg) => (
                        <div key={lg.seq} className="py-1.5 flex items-start justify-between gap-2 text-[11px]">
                          <div className="min-w-0">
                            <span className="font-mono text-slate-400 mr-1.5">{formatTimeId(lg.scanned_at)}</span>
                            <span className="font-mono font-bold text-slate-900 dark:text-white">{lg.raw_code}</span>
                            <div className="text-slate-500 truncate">{lg.nama_produk}</div>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                              lg.result === 'ok'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : lg.result === 'manual_adjust'
                                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {lg.result === 'ok'
                              ? 'Cocok'
                              : lg.result === 'manual_adjust'
                                ? 'Manual'
                                : lg.result === 'over_qty'
                                  ? 'Lebih'
                                  : 'Salah'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Right: SKU Scan Input + Comparison Checklist */}
              <div className="space-y-3 lg:col-span-2">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                      2. Scan Produk & Komparasi Item Pesanan
                    </div>
                    <div
                      className={`px-2.5 py-1 rounded-full text-xs font-extrabold tabular-nums ${
                        scanProgress.isComplete
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      Progres: {scanProgress.scanned} / {scanProgress.expected} pcs
                    </div>
                  </div>

                  {/* SKU Scan Input */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = skuInput.trim();
                      setSkuInput('');
                      if (v) handleScanSku(v);
                    }}
                    className="p-3.5 bg-slate-50 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800 flex gap-2"
                  >
                    <div className="relative flex-1">
                      <ScanLine className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        ref={skuInputRef}
                        type="text"
                        value={skuInput}
                        onChange={(e) => setSkuInput(e.target.value)}
                        placeholder="Scan barcode produk (SKU) di sini..."
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border-2 border-emerald-500/40 focus:border-emerald-600 bg-white dark:bg-slate-900 font-mono text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!skuInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold disabled:opacity-50 cursor-pointer"
                    >
                      Cek SKU
                    </button>
                  </form>

                  {/* Comparison Table */}
                  <div className="p-3.5 space-y-2.5">
                    {expectedItems.map((it) => {
                      const isManualOnly = it.check_mode === 'manual_check';
                      const done = isManualOnly ? Boolean(it.checked_manual) : it.scanned_qty >= it.expected_qty;
                      const partial = !isManualOnly && it.scanned_qty > 0 && it.scanned_qty < it.expected_qty;
                      return (
                        <div
                          key={it.sku}
                          className={`p-3 rounded-xl border flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                            done
                              ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/60 dark:bg-emerald-950/20'
                              : partial
                                ? 'border-amber-200 bg-amber-50/40 dark:border-amber-800/60 dark:bg-amber-950/20'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {done ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                            ) : (
                              <div className="w-5 h-5 rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white truncate">
                                {it.nama_produk}{' '}
                                {it.size && it.size !== '-' && (
                                  <span className="text-indigo-600 dark:text-indigo-400">({it.size})</span>
                                )}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 flex items-center gap-2">
                                <span>{it.sku}</span>
                                {isManualOnly && (
                                  <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 font-sans text-[10px]">
                                    Kemasan / Cek Manual
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 ml-auto">
                            {isManualOnly ? (
                              <button
                                type="button"
                                onClick={() => handleToggleManualCheckItem(it.sku)}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                                  done
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {done ? 'Sudah Dicek ✓' : `Tandai (${it.expected_qty})`}
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleManualAdjustQty(it.sku, -1)}
                                  disabled={it.scanned_qty <= 0}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 disabled:opacity-30 cursor-pointer"
                                  title="Kurangi 1"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <div className="min-w-[64px] text-center font-mono">
                                  <span
                                    className={`text-sm font-black ${
                                      done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                                    }`}
                                  >
                                    {it.scanned_qty}
                                  </span>
                                  <span className="text-slate-400"> / {it.expected_qty}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleManualAdjustQty(it.sku, 1)}
                                  disabled={it.scanned_qty >= it.expected_qty}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 disabled:opacity-30 cursor-pointer"
                                  title="Konfirmasi Manual +1 (bila label SKU rusak)"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Footer Actions */}
                  <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSavePacking('kendala')}
                      disabled={isSavingPacking}
                      className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      <span>Simpan sebagai Kendala</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSavePacking()}
                      disabled={isSavingPacking}
                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSavingPacking ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                      <span>
                        {scanProgress.isComplete
                          ? 'Selesai & Simpan Packing'
                          : `Simpan Packing (${scanProgress.scanned}/${scanProgress.expected})`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* REKAP PACKING & BUKTI BANDING MARKETPLACE */
        <div className="space-y-3">
          {userIsAdmin && packingMode === 'system_docs' && (
            <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
              <span>
                Rekap sementara tersimpan di cadangan dokumen cloud. Untuk tabel native terindeks, jalankan SQL di Supabase B.
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(UNIVERSAL_PACKING_HANDOVER_SQL);
                  onShowToast('Skrip SQL Supabase B berhasil disalin', 'success');
                }}
                className="px-2.5 py-1 rounded-lg border border-amber-400 bg-white dark:bg-slate-900 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Salin SQL Tabel
              </button>
            </div>
          )}

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari No. Order, Resi, SKU, No. Packing, Petugas..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
              <select
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value as any)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="all">Semua Channel</option>
                {Object.entries(UNIVERSAL_SOURCE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as any)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="all">Semua Status</option>
                <option value="sesuai">Sesuai</option>
                <option value="sebagian">Sebagian</option>
                <option value="kendala">Kendala</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-500'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('card')}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    viewMode === 'card'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-500'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => loadRekapRecords(true)}
                disabled={loadingRekap}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingRekap ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Segarkan</span>
              </button>
              <button
                type="button"
                onClick={() => exportPackingRecordsToCsv(filteredRecords)}
                disabled={filteredRecords.length === 0}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {loadingRekap ? (
            <div className="py-10 text-center text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Memuat rekap packing...
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-10 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500">
              Belum ada data rekap scan packing.
            </div>
          ) : viewMode === 'table' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto bg-white dark:bg-slate-900">
              <table className="w-full min-w-[880px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                    <th className="p-2.5">Waktu Packing</th>
                    <th className="p-2.5">No. Packing & Meja</th>
                    <th className="p-2.5">Channel</th>
                    <th className="p-2.5">No. Pesanan & Resi</th>
                    <th className="p-2.5">Petugas</th>
                    <th className="p-2.5 text-center">Item / Scan</th>
                    <th className="p-2.5 text-center">Status</th>
                    <th className="p-2.5">Serah Terima Kurir</th>
                    <th className="p-2.5 text-right">Bukti Banding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRecords.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedDetail(r)}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="p-2.5 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          {formatTimeId(r.completed_at)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {r.completed_at.slice(0, 10)} · {formatDurationSec(r.duration_sec)}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{r.packing_no}</div>
                        <div className="text-[11px] text-slate-500">{r.station_name || '-'}</div>
                      </td>
                      <td className="p-2.5 font-bold">{r.source_label}</td>
                      <td className="p-2.5">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{r.order_no}</div>
                        <div className="font-mono text-[11px] text-slate-500">{r.tracking_no || '-'}</div>
                      </td>
                      <td className="p-2.5 font-semibold">{r.operator_name}</td>
                      <td className="p-2.5 text-center font-mono font-bold">
                        {r.scanned_qty}/{r.expected_qty}
                        {r.wrong_scan_count > 0 && (
                          <div className="text-[10px] text-rose-600">({r.wrong_scan_count}x salah)</div>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            r.status === 'sesuai'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : r.status === 'sebagian'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono text-[11px]">
                        {r.handover_no ? (
                          <div>
                            <div className="font-bold text-emerald-700 dark:text-emerald-400">{r.handover_no}</div>
                            <div className="text-[10px] text-slate-500">{formatTimeId(r.handed_over_at)}</div>
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-right whitespace-nowrap space-x-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setSelectedDetail(r)}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Detail
                        </button>
                        <button
                          type="button"
                          onClick={() => printUniversalPackingAppealReport(r)}
                          className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          Banding
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredRecords.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{r.packing_no}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                        r.status === 'sesuai'
                          ? 'bg-emerald-100 text-emerald-800'
                          : r.status === 'sebagian'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white">{r.order_no}</div>
                  <div className="text-[11px] text-slate-500 font-mono">Resi: {r.tracking_no || '-'}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    {r.source_label} · {r.operator_name} · {r.scanned_qty}/{r.expected_qty} pcs ·{' '}
                    {formatDateTimeId(r.completed_at)}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDetail(r)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      Detail Log
                    </button>
                    <button
                      type="button"
                      onClick={() => printUniversalPackingAppealReport(r)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      Cetak Banding
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal Detail & Bukti Banding Marketplace */}
      {selectedDetail && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-black text-indigo-600 dark:text-indigo-400">
                    {selectedDetail.packing_no}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                    {selectedDetail.source_label}
                  </span>
                </div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  Order: {selectedDetail.order_no} · Resi: {selectedDetail.tracking_no || '-'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[10px] text-slate-500">Petugas & Meja</div>
                  <div className="font-bold">
                    {selectedDetail.operator_name} ({selectedDetail.station_name})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Mulai — Selesai</div>
                  <div className="font-mono font-bold">
                    {formatTimeId(selectedDetail.started_at)} - {formatTimeId(selectedDetail.completed_at)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Durasi & Qty</div>
                  <div className="font-bold">
                    {formatDurationSec(selectedDetail.duration_sec)} · {selectedDetail.scanned_qty}/
                    {selectedDetail.expected_qty} pcs
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Serah Terima Kurir</div>
                  <div className="font-mono font-bold">
                    {selectedDetail.handover_no
                      ? `${selectedDetail.handover_no} (${formatTimeId(selectedDetail.handed_over_at)})`
                      : 'Belum ada manifest'}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-extrabold mb-1.5">Komparasi Item Pesanan vs Scan Aktual</div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
                        <th className="p-2">SKU</th>
                        <th className="p-2">Produk</th>
                        <th className="p-2 text-center">Size</th>
                        <th className="p-2 text-center">Scan / Pesan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedDetail.expected_items.map((it) => (
                        <tr key={it.sku}>
                          <td className="p-2 font-mono font-bold">{it.sku}</td>
                          <td className="p-2">{it.nama_produk}</td>
                          <td className="p-2 text-center">{it.size}</td>
                          <td className="p-2 text-center font-mono font-bold">
                            {it.check_mode === 'manual_check'
                              ? it.checked_manual
                                ? `${it.expected_qty}/${it.expected_qty} (Manual)`
                                : `0/${it.expected_qty}`
                              : `${it.scanned_qty}/${it.expected_qty}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <div className="font-extrabold mb-1.5">
                  Kronologi Scan Per Detik ({selectedDetail.scanned_logs.length} log)
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedDetail.scanned_logs.map((lg) => (
                    <div key={lg.seq} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-mono text-slate-400 mr-2">#{lg.seq}</span>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-2">
                          {formatTimeId(lg.scanned_at)}
                        </span>
                        <span className="font-mono font-bold mr-1.5">{lg.raw_code}</span>
                        <span className="text-slate-600 dark:text-slate-300">{lg.nama_produk}</span>
                      </div>
                      <span className="font-bold shrink-0">{lg.result}</span>
                    </div>
                  ))}
                </div>
              </div>

              {selectedDetail.photo_urls && selectedDetail.photo_urls.length > 0 && (
                <div>
                  <div className="font-extrabold mb-1.5">Foto Bukti Google Drive</div>
                  <div className="flex flex-wrap gap-2">
                    {selectedDetail.photo_urls.map((u, i) => (
                      <a
                        key={u}
                        href={u}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700"
                      >
                        <img src={u} alt={`Bukti ${i + 1}`} className="w-full h-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                {userIsAdmin && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Hapus rekaman packing ${selectedDetail.packing_no}?`)) return;
                      await deleteUniversalPackingRecord(selectedDetail.id, actorName);
                      setSelectedDetail(null);
                      loadRekapRecords(false);
                      onShowToast('Rekaman packing dihapus', 'success');
                    }}
                    className="px-3 py-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(buildMarketplaceAppealText(selectedDetail));
                    onShowToast('Teks bukti banding tersalin ke clipboard', 'success');
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Salin Teks Banding
                </button>
                <button
                  type="button"
                  onClick={() => printUniversalPackingAppealReport(selectedDetail)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Berita Acara A4 / PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
