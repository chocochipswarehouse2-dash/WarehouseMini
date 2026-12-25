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
import { lookupProductBySku } from '../../utils/productLookup';
import { partialSearchMatch } from '../../utils/sortUtils';
import { getLocalDbMeta, setLocalDbMeta } from '../../services/localDb';
import { CameraScanner } from '../CameraScanner';
import { compressImage } from '../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import {
  UniversalOrderRecord,
  UniversalOrderSource,
  UniversalPackingExpectedItem,
  UniversalPackingScanLog,
  UniversalPackingRecord,
  PendingPackingPhoto,
  QueuedPackingSubmission,
  UNIVERSAL_SOURCE_LABELS,
  UNIVERSAL_PACKING_HANDOVER_SQL,
  sanitizeScanBarcodeInput,
  diagnoseWrongPackingScan,
  createOfflineEmergencyOrder,
  createManualPackingSessionOrder,
  warmUniversalOfflineOrdersCache,
  lookupUniversalOrderByCode,
  attachTrackingNoToUniversalOrder,
  validateTrackingNoForOrder,
  validateOrderForPacking,
  findExistingPackingByCode,
  createInitialPackingItems,
  applyPackingSkuScan,
  saveOrQueueUniversalPackingRecord,
  getPackingOutbox,
  syncPackingOutbox,
  fetchUniversalPackingRecords,
  searchUniversalPackingRecords,
  formatUtcToWibYmd,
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
  isVisible?: boolean;
}

const STATION_STORAGE_KEY = 'wms_packing_station_name';
const PACKING_DRAFT_STORAGE_KEY = 'wms_universal_packing_draft_v1';
const PACKING_DRAFT_PHOTOS_IDB_KEY = 'wms_universal_packing_draft_photos_v1';

interface SavedPackingDraft {
  subTab: 'station' | 'rekap';
  activeOrder: UniversalOrderRecord | null;
  startedAt: string;
  expectedItems: UniversalPackingExpectedItem[];
  scannedLogs: UniversalPackingScanLog[];
  wrongScanCount: number;
  photoUrls: string[];
  packingNotes: string;
}

function readInitialPackingDraft(): SavedPackingDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PACKING_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedPackingDraft;
  } catch {
    return null;
  }
}

export const UniversalPackingWorkspace: React.FC<UniversalPackingWorkspaceProps> = ({
  session = null,
  productCatalog = [],
  onShowToast = () => {},
  defaultSubTab = 'station',
  isVisible = true,
}) => {
  const actorName = getUserPersonName(
    session?.username || session?.name,
    session?.name || session?.username || 'Admin'
  );
  const userIsAdmin = isSuperadmin(session);
  const initialDraft = useMemo(() => readInitialPackingDraft(), []);

  const [subTab, setSubTab] = useState<'station' | 'rekap'>(initialDraft?.subTab || defaultSubTab);
  const [stationName, setStationName] = useState<string>(() => {
    try {
      return localStorage.getItem(STATION_STORAGE_KEY) || 'Meja Packing 1';
    } catch {
      return 'Meja Packing 1';
    }
  });

  // Connectivity & Offline Outbox state
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [outboxItems, setOutboxItems] = useState<QueuedPackingSubmission[]>([]);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [isWarmingCache, setIsWarmingCache] = useState(false);
  const [offlineMissCode, setOfflineMissCode] = useState<string | null>(null);
  const [offlineMissServerError, setOfflineMissServerError] = useState<string | null>(null);

  // Active Station State (restored from draft if any)
  const [stationMode, setStationMode] = useState<'order' | 'manual'>(() =>
    initialDraft?.activeOrder?.manual_packing ? 'manual' : 'order'
  );
  const [manualRefCode, setManualRefCode] = useState('');
  const [manualChannelLabel, setManualChannelLabel] = useState('Umum');
  const [manualRecipient, setManualRecipient] = useState('');
  const [orderInput, setOrderInput] = useState('');
  const [linkOrderInput, setLinkOrderInput] = useState('');
  const [isLinkingOrder, setIsLinkingOrder] = useState(false);
  const [skuInput, setSkuInput] = useState('');
  const [isLookingUpOrder, setIsLookingUpOrder] = useState(false);
  const [isSavingPacking, setIsSavingPacking] = useState(false);
  const [showCamera, setShowCamera] = useState(false);

  const [activeOrder, setActiveOrder] = useState<UniversalOrderRecord | null>(initialDraft?.activeOrder || null);
  const [startedAt, setStartedAt] = useState<string>(initialDraft?.startedAt || '');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [expectedItems, setExpectedItems] = useState<UniversalPackingExpectedItem[]>(initialDraft?.expectedItems || []);
  const [scannedLogs, setScannedLogs] = useState<UniversalPackingScanLog[]>(initialDraft?.scannedLogs || []);
  const [wrongScanCount, setWrongScanCount] = useState(initialDraft?.wrongScanCount || 0);
  const [photoUrls, setPhotoUrls] = useState<string[]>(initialDraft?.photoUrls || []);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPackingPhoto[]>([]);
  const [pendingPhotosHydrated, setPendingPhotosHydrated] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [packingNotes, setPackingNotes] = useState(initialDraft?.packingNotes || '');

  const [duplicateAlert, setDuplicateAlert] = useState<{
    order: UniversalOrderRecord;
    previous: UniversalPackingRecord;
  } | null>(null);
  const [ambiguousOrders, setAmbiguousOrders] = useState<{
    code: string;
    list: UniversalOrderRecord[];
  } | null>(null);
  const [rejectedOrderAlert, setRejectedOrderAlert] = useState<{
    order: UniversalOrderRecord;
    reason: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; msg: string; detail?: string } | null>(
    () =>
      initialDraft?.activeOrder
        ? {
            type: 'warn',
            msg: `Sesi packing ${initialDraft.activeOrder.order_no} dipulihkan (${initialDraft.scannedLogs?.length || 0} log scan).`,
          }
        : null
  );
  const [lastSavedRecord, setLastSavedRecord] = useState<UniversalPackingRecord | null>(null);

  // Rekap & Bukti Banding State
  const [records, setRecords] = useState<UniversalPackingRecord[]>([]);
  const [serverSearchRecords, setServerSearchRecords] = useState<UniversalPackingRecord[] | null>(null);
  const [searchingServer, setSearchingServer] = useState(false);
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
  const linkOrderInputRef = useRef<HTMLInputElement>(null);
  const skuInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STATION_STORAGE_KEY, stationName);
    } catch {}
  }, [stationName]);

  // Turn off live barcode camera stream if switching away from Packing tab
  useEffect(() => {
    if (!isVisible && showCamera) {
      setShowCamera(false);
    }
  }, [isVisible, showCamera]);

  // Hydrate pending offline photos from IndexedDB on mount
  useEffect(() => {
    getLocalDbMeta<PendingPackingPhoto[]>(PACKING_DRAFT_PHOTOS_IDB_KEY)
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setPendingPhotos(list);
      })
      .catch(() => {})
      .finally(() => setPendingPhotosHydrated(true));
  }, []);

  // Auto-persist active packing draft (anti-hilang pindah tab / refresh)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (!activeOrder) {
        if (subTab === 'rekap') {
          localStorage.setItem(
            PACKING_DRAFT_STORAGE_KEY,
            JSON.stringify({
              subTab,
              activeOrder: null,
              startedAt: '',
              expectedItems: [],
              scannedLogs: [],
              wrongScanCount: 0,
              photoUrls: [],
              packingNotes: '',
            } satisfies SavedPackingDraft)
          );
        } else {
          localStorage.removeItem(PACKING_DRAFT_STORAGE_KEY);
        }
        return;
      }
      const { raw_online_order: _omit, ...slimOrder } = activeOrder;
      localStorage.setItem(
        PACKING_DRAFT_STORAGE_KEY,
        JSON.stringify({
          subTab,
          activeOrder: slimOrder,
          startedAt,
          expectedItems,
          scannedLogs: scannedLogs.slice(0, 150),
          wrongScanCount,
          photoUrls,
          packingNotes,
        } satisfies SavedPackingDraft)
      );
    } catch {}
  }, [subTab, activeOrder, startedAt, expectedItems, scannedLogs, wrongScanCount, photoUrls, packingNotes]);

  useEffect(() => {
    if (!pendingPhotosHydrated) return;
    setLocalDbMeta(PACKING_DRAFT_PHOTOS_IDB_KEY, pendingPhotos.length > 0 ? pendingPhotos : null).catch(() => {});
  }, [pendingPhotos, pendingPhotosHydrated]);

  const refreshOutbox = useCallback(async () => {
    const q = await getPackingOutbox();
    setOutboxItems(q);
    return q;
  }, []);

  const handleSyncOutbox = useCallback(
    async (silent = false) => {
      if (isSyncingOutbox) return;
      setIsSyncingOutbox(true);
      try {
        const res = await syncPackingOutbox(productCatalog);
        await refreshOutbox();
        if (res.syncedCount > 0) {
          onShowToast(
            `${res.syncedCount} paket antrean offline (termasuk foto Google Drive) berhasil disinkronkan!`,
            'success'
          );
        } else if (!silent && res.errors.length > 0) {
          onShowToast(`Sebagian gagal sinkron: ${res.errors[0]}`, 'warning');
        }
      } finally {
        setIsSyncingOutbox(false);
      }
    },
    [isSyncingOutbox, productCatalog, refreshOutbox, onShowToast]
  );

  // Monitor online/offline & auto-sync outbox on reconnect
  useEffect(() => {
    refreshOutbox().then((q) => {
      if ((typeof navigator === 'undefined' || navigator.onLine) && q.length > 0) {
        handleSyncOutbox(true);
      }
    });
    const onOnline = () => {
      setIsOnline(true);
      handleSyncOutbox(false);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshOutbox, handleSyncOutbox]);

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

  // Pencarian & filter tanggal on-demand ke seluruh riwayat Supabase B (menjangkau data di luar 300 baris terbaru)
  useEffect(() => {
    if (subTab !== 'rekap') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3 && !filterDate) {
      setServerSearchRecords(null);
      setSearchingServer(false);
      return;
    }

    let cancelled = false;
    setSearchingServer(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchUniversalPackingRecords({
          query: trimmed,
          date: filterDate,
          source: filterSource,
          status: filterStatus,
          limit: 200,
        });
        if (!cancelled) {
          setServerSearchRecords(res);
        }
      } catch (err: any) {
        if (!cancelled) {
          console.warn('[RekapPacking] Gagal mencari arsip packing:', err?.message || err);
        }
      } finally {
        if (!cancelled) {
          setSearchingServer(false);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [subTab, searchQuery, filterDate, filterSource, filterStatus]);

  const activateOrderForPacking = useCallback((order: UniversalOrderRecord, warningMsg?: string) => {
    const nowIso = new Date().toISOString();
    setActiveOrder(order);
    setStartedAt(nowIso);
    setExpectedItems(createInitialPackingItems(order));
    setScannedLogs([]);
    setWrongScanCount(0);
    setPhotoUrls([]);
    setPendingPhotos([]);
    setPackingNotes('');
    setDuplicateAlert(null);
    setAmbiguousOrders(null);
    setRejectedOrderAlert(null);
    setOfflineMissCode(null);
    setOfflineMissServerError(null);
    setLinkOrderInput('');
    setLastSavedRecord(null);
    const isManual = Boolean(order.manual_packing);
    setStationMode(isManual ? 'manual' : 'order');
    playSuccessBeep();
    setFeedback({
      type: warningMsg ? 'warn' : 'ok',
      msg:
        warningMsg ||
        (isManual
          ? `Mode Scan Manual aktif (${order.order_no}). Scan semua barang yang di-packing untuk pencatatan & timestamp.`
          : `Pesanan ${order.order_no} (${order.source_label}) siap di-packing. Lanjutkan scan barcode SKU produk.`),
    });
  }, []);

  const handleLookupOrder = useCallback(
    async (rawCode: string) => {
      const clean = String(rawCode || '').trim();
      if (!clean || isLookingUpOrder) return;
      setIsLookingUpOrder(true);
      setDuplicateAlert(null);
      setAmbiguousOrders(null);
      setRejectedOrderAlert(null);
      setOfflineMissCode(null);
      setOfflineMissServerError(null);

      try {
        const { bestMatch, candidates, fromOfflineCache, lookupError } = await lookupUniversalOrderByCode(clean, {
          productCatalog,
        });

        if (!bestMatch) {
          playErrorBeep();
          const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
          setOfflineMissCode(clean);
          setOfflineMissServerError(!offlineNow && lookupError ? lookupError : null);
          setLinkOrderInput('');
          setFeedback({
            type: offlineNow || lookupError ? 'warn' : 'err',
            msg: offlineNow
              ? `Mode Offline: "${clean}" belum ada di cache lokal. Anda dapat membuka Mode Scan Offline untuk merekam isi paket.`
              : lookupError
                ? `Gagal memeriksa "${clean}" karena gangguan koneksi server.`
                : `Resi / No. Pesanan "${clean}" belum ditemukan di data pesanan WMS.`,
            detail: offlineNow
              ? undefined
              : lookupError
                ? `${lookupError} Tekan "Coba Cari Lagi" — jangan langsung masuk Scan Manual jika pesanan sebenarnya sudah ada.`
                : 'Jika pesanan ada di Data Pesanan tetapi No. Resinya masih kosong (sering terjadi pada TikTok/Shopee sebelum impor ulang Tab Semua), scan No. Pesanan pada label di bawah untuk langsung membuka pesanan & menautkan resi.',
          });
          if (!offlineNow && !lookupError) {
            // Jangan curi fokus ke input "Tautkan resi" — biarkan tetap di input scan utama
            // agar scan paket berikutnya tidak menempelkan resi lama ke pesanan lain.
            setTimeout(() => orderInputRef.current?.focus(), 80);
          }
          return;
        }

        const activeDiffSources = candidates.filter((c) => {
          const st = String(c.current_status || '').toLowerCase();
          return (
            st !== 'handed_over' &&
            st !== 'selesai' &&
            st !== 'dikirim' &&
            st !== 'diambil' &&
            st !== 'cancelled' &&
            st !== 'batal' &&
            st !== 'returned' &&
            st !== 'hold'
          );
        });
        if (activeDiffSources.length > 1) {
          const exactResiMatches = activeDiffSources.filter(
            (c) => String(c.tracking_no || '').trim().toUpperCase() === clean.toUpperCase()
          );
          if (exactResiMatches.length !== 1) {
            setAmbiguousOrders({ code: clean, list: activeDiffSources });
            setFeedback({
              type: 'warn',
              msg: `Ada ${activeDiffSources.length} pesanan cocok untuk "${clean}". Pilih salah satu secara manual.`,
            });
            return;
          }
        }

        const check = validateOrderForPacking(bestMatch);
        if (!check.allowed) {
          playErrorBeep();
          const reasonText = check.reason || `Pesanan ${bestMatch.order_no} dibatalkan / On Hold.`;
          setRejectedOrderAlert({ order: bestMatch, reason: reasonText });
          setFeedback({ type: 'err', msg: reasonText });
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

        const warnText = fromOfflineCache
          ? check.warning
            ? `${check.warning} · Data dimuat dari cache offline.`
            : `Mode Offline: Pesanan ${bestMatch.order_no} dimuat dari cache lokal. Scan tetap tersimpan aman.`
          : check.warning;
        activateOrderForPacking(bestMatch, warnText);
      } catch (err: any) {
        playErrorBeep();
        setOfflineMissCode(clean);
        setFeedback({ type: 'err', msg: err?.message || 'Gagal memeriksa pesanan.' });
      } finally {
        setIsLookingUpOrder(false);
      }
    },
    [isLookingUpOrder, productCatalog, activateOrderForPacking]
  );

  const handleStartManualSession = useCallback(
    async (overrideRef?: string, forceManual = false) => {
      const rawRef = String(overrideRef !== undefined ? overrideRef : manualRefCode).trim();

      // Guard Anti-Salah-Masuk Scan Manual: bila kode resi/order sudah terdaftar di WMS, otomatis buka di Scan Pesanan
      if (!forceManual && rawRef.length >= 6 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        setIsLookingUpOrder(true);
        try {
          const { bestMatch, fromOfflineCache, lookupError } = await lookupUniversalOrderByCode(rawRef, {
            productCatalog,
          });
          if (!bestMatch && lookupError) {
            playErrorBeep();
            setOfflineMissCode(rawRef);
            setOfflineMissServerError(lookupError);
            setFeedback({
              type: 'warn',
              msg: `Pengecekan otomatis "${rawRef}" tertunda karena gangguan koneksi server.`,
              detail: `${lookupError} Pilih "Coba Cari Lagi" untuk memeriksa pesanan, atau "Lanjut Scan Manual" bila memang paket manual di luar WMS.`,
            });
            return;
          }
          if (bestMatch) {
            setStationMode('order');
            setManualRefCode('');
            setManualRecipient('');

            const check = validateOrderForPacking(bestMatch);
            if (!check.allowed) {
              playErrorBeep();
              const reasonText = check.reason || `Pesanan ${bestMatch.order_no} dibatalkan / On Hold.`;
              setRejectedOrderAlert({ order: bestMatch, reason: reasonText });
              setFeedback({
                type: 'err',
                msg: reasonText,
              });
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

            const warnText = `Kode "${rawRef}" sudah terdaftar di ${bestMatch.source_label} (${bestMatch.order_no}). Otomatis dibuka di mode Scan Pesanan.${
              fromOfflineCache ? ' · Dimuat dari cache offline.' : check.warning ? ` · ${check.warning}` : ''
            }`;
            activateOrderForPacking(bestMatch, warnText);
            return;
          }
        } catch {
          // Lanjutkan ke sesi Scan Manual jika pengecekan gagal
        } finally {
          setIsLookingUpOrder(false);
        }
      }

      const ord = createManualPackingSessionOrder({
        refCode: rawRef,
        trackingNo: rawRef,
        channelLabel: manualChannelLabel,
        recipientName: manualRecipient,
      });
      setManualRefCode('');
      setManualRecipient('');
      activateOrderForPacking(ord);
    },
    [manualRefCode, manualChannelLabel, manualRecipient, productCatalog, activateOrderForPacking]
  );

  const handleLinkMissingResiByOrderNo = useCallback(
    async (rawOrderNo: string) => {
      const cleanOrderNo = String(rawOrderNo || '').trim();
      const missingResi = String(offlineMissCode || '').trim();
      if (!cleanOrderNo || !missingResi || isLinkingOrder) return;

      setIsLinkingOrder(true);
      setDuplicateAlert(null);
      setAmbiguousOrders(null);
      try {
        const { bestMatch } = await lookupUniversalOrderByCode(cleanOrderNo, {
          productCatalog,
        });
        if (!bestMatch) {
          playErrorBeep();
          setFeedback({
            type: 'err',
            msg: `No. Pesanan "${cleanOrderNo}" juga belum ditemukan di data pesanan WMS.`,
            detail: `Pastikan file pesanan sudah diimpor atau gunakan tombol Lanjut Scan Manual untuk resi ${missingResi}.`,
          });
          return;
        }

        const check = validateOrderForPacking(bestMatch);
        if (!check.allowed) {
          playErrorBeep();
          const reasonText = check.reason || `Pesanan ${bestMatch.order_no} dibatalkan / On Hold.`;
          setRejectedOrderAlert({ order: bestMatch, reason: reasonText });
          setFeedback({ type: 'err', msg: reasonText });
          return;
        }

        const existing = await findExistingPackingByCode(
          bestMatch.order_no,
          bestMatch.tracking_no || missingResi
        );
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

        let targetOrder = bestMatch;
        let linkMsg = '';
        const existingOrderResi = String(bestMatch.tracking_no || '').trim();
        if (!existingOrderResi || existingOrderResi === '-') {
          const trackValidation = validateTrackingNoForOrder(missingResi, bestMatch);
          if (!trackValidation.ok) {
            playErrorBeep();
            setFeedback({
              type: 'err',
              msg: trackValidation.reason || `Resi "${missingResi}" tidak cocok dengan pesanan ${bestMatch.order_no}.`,
              detail:
                'Pastikan resi dan nomor pesanan berasal dari paket yang sama. Klik Batal untuk memindai paket baru.',
            });
            return;
          }

          const confirmed = window.confirm(
            `Tautkan resi ${missingResi} ke pesanan ${bestMatch.order_no} (${
              bestMatch.courier_name || '-'
            } · ${bestMatch.recipient_name || '-'})?`
          );
          if (!confirmed) {
            setFeedback({
              type: 'warn',
              msg: `Penautan resi ${missingResi} ke ${bestMatch.order_no} dibatalkan.`,
            });
            return;
          }
        }

        try {
          const linkRes = await attachTrackingNoToUniversalOrder(bestMatch, missingResi, actorName);
          targetOrder = linkRes.updatedOrder;
          if (linkRes.saved) {
            onShowToast(`Resi ${missingResi} berhasil ditautkan ke ${targetOrder.order_no}`, 'success');
            linkMsg = `Resi ${missingResi} otomatis ditautkan ke pesanan ${targetOrder.order_no} (${targetOrder.source_label}). Lanjutkan scan barcode SKU produk.${
              check.warning ? ` · ${check.warning}` : ''
            }`;
          } else if (linkRes.skippedReason === 'invalid_tracking') {
            playErrorBeep();
            setFeedback({
              type: 'err',
              msg: linkRes.errorMessage || `Resi "${missingResi}" ditolak.`,
            });
            return;
          } else if (linkRes.skippedReason === 'already_has_tracking') {
            linkMsg = `Pesanan ${bestMatch.order_no} sudah memiliki resi ${bestMatch.tracking_no} (tidak ditimpa). Lanjutkan scan barcode SKU produk.`;
          }
        } catch (patchErr: any) {
          linkMsg = `Pesanan ${bestMatch.order_no} ditemukan, namun resi gagal disimpan otomatis (${
            patchErr?.message || 'gangguan jaringan'
          }). Lanjutkan scan SKU.`;
        }

        activateOrderForPacking(targetOrder, linkMsg || check.warning);
      } catch (err: any) {
        playErrorBeep();
        setFeedback({ type: 'err', msg: err?.message || 'Gagal menautkan resi ke nomor pesanan.' });
      } finally {
        setIsLinkingOrder(false);
      }
    },
    [offlineMissCode, isLinkingOrder, productCatalog, actorName, onShowToast, activateOrderForPacking]
  );

  const handleScanSku = useCallback(
    (rawBarcode: string) => {
      if (!activeOrder) return;
      const nowIso = new Date().toISOString();

      // Mode Scan Manual (tanpa komparasi pesanan — pendataan & timestamp packing bebas)
      if (activeOrder.manual_packing) {
        const clean = sanitizeScanBarcodeInput(rawBarcode).toUpperCase();
        if (!clean) return;
        const master = lookupProductBySku(clean, productCatalog);
        const namaProduk = master.found ? master.nama_produk : `Produk Manual (${clean})`;
        const sizeLabel = master.found ? master.size || '-' : '-';
        const seq = scannedLogs.length + 1;
        playSuccessBeep();
        setExpectedItems((prev) => {
          const idx = prev.findIndex((it) => it.sku.trim().toUpperCase() === clean);
          if (idx >= 0) {
            return prev.map((it, i) =>
              i === idx ? { ...it, expected_qty: it.expected_qty + 1, scanned_qty: it.scanned_qty + 1 } : it
            );
          }
          return [
            ...prev,
            {
              sku: clean,
              nama_produk: namaProduk,
              size: sizeLabel,
              expected_qty: 1,
              scanned_qty: 1,
              item_type: 'sale',
              check_mode: 'scan',
            },
          ];
        });
        setScannedLogs((prev) => [
          {
            seq,
            sku: clean,
            raw_code: clean,
            nama_produk: namaProduk,
            size: sizeLabel,
            scanned_at: nowIso,
            result: 'ok',
            master_registered: master.found,
            note: 'Scan manual (dokumentasi & timestamp)',
          },
          ...prev,
        ]);
        setFeedback({
          type: 'ok',
          msg: `[${formatTimeId(nowIso)}] Terscan: ${namaProduk}${sizeLabel !== '-' ? ` (${sizeLabel})` : ''}`,
        });
        return;
      }

      // Offline emergency order mode: accept valid Master Produk SKUs dynamically & still guard unregistered barcodes
      if (activeOrder.offline_emergency) {
        const clean = sanitizeScanBarcodeInput(rawBarcode).toUpperCase();
        if (!clean) return;
        const master = lookupProductBySku(clean, productCatalog);
        const seq = scannedLogs.length + 1;
        if (master.found) {
          playSuccessBeep();
          setExpectedItems((prev) => {
            const idx = prev.findIndex((it) => it.sku.trim().toUpperCase() === clean);
            if (idx >= 0) {
              return prev.map((it, i) =>
                i === idx ? { ...it, expected_qty: it.expected_qty + 1, scanned_qty: it.scanned_qty + 1 } : it
              );
            }
            return [
              ...prev,
              {
                sku: clean,
                nama_produk: master.nama_produk,
                size: master.size || '-',
                expected_qty: 1,
                scanned_qty: 1,
                item_type: 'sale',
                check_mode: 'scan',
              },
            ];
          });
          setScannedLogs((prev) => [
            {
              seq,
              sku: clean,
              raw_code: clean,
              nama_produk: master.nama_produk,
              size: master.size || '-',
              scanned_at: nowIso,
              result: 'ok',
              master_registered: true,
              note: 'Scan offline — menunggu pencocokan pesanan saat online',
            },
            ...prev,
          ]);
          setFeedback({
            type: 'ok',
            msg: `[${formatTimeId(nowIso)}] Terscan (Offline): ${master.nama_produk} (${master.size || '-'})`,
          });
          return;
        }
        const diag = diagnoseWrongPackingScan(rawBarcode, expectedItems, activeOrder, productCatalog);
        playErrorBeep();
        setWrongScanCount((c) => c + 1);
        setScannedLogs((prev) => [
          {
            seq,
            sku: diag.cleanCode,
            raw_code: diag.cleanCode,
            nama_produk: diag.namaProduk,
            size: diag.size,
            scanned_at: nowIso,
            result: diag.result,
            note: diag.logNote,
            master_registered: diag.masterRegistered,
            diagnostic_kind: diag.diagnosticKind,
            suggested_sku: diag.suggestedSku,
            suggested_product: diag.suggestedProduct,
          },
          ...prev,
        ]);
        setFeedback({ type: 'err', msg: diag.bannerMsg, detail: diag.logNote });
        return;
      }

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
            master_registered: true,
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
            master_registered: true,
          },
          ...prev,
        ]);
        setFeedback({
          type: 'err',
          msg: `KELEBIHAN QTY: ${result.matchedItem.sku} (${result.matchedItem.nama_produk}) sudah terpenuhi ${result.matchedItem.expected_qty} pcs!`,
        });
      } else {
        const diag = diagnoseWrongPackingScan(rawBarcode, expectedItems, activeOrder, productCatalog);
        playErrorBeep();
        setWrongScanCount((c) => c + 1);
        setScannedLogs((prev) => [
          {
            seq,
            sku: diag.cleanCode,
            raw_code: diag.cleanCode,
            nama_produk: diag.namaProduk,
            size: diag.size,
            scanned_at: nowIso,
            result: diag.result,
            note: diag.logNote,
            master_registered: diag.masterRegistered,
            diagnostic_kind: diag.diagnosticKind,
            suggested_sku: diag.suggestedSku,
            suggested_product: diag.suggestedProduct,
          },
          ...prev,
        ]);
        setFeedback({
          type: 'err',
          msg: diag.bannerMsg,
          detail: diag.suggestedSku
            ? `Dugaan kode benar: ${diag.suggestedSku} — ${diag.suggestedProduct || ''}`
            : diag.logNote,
        });
      }
    },
    [activeOrder, expectedItems, scannedLogs.length, productCatalog]
  );

  const handleManualAdjustQty = (sku: string, delta: 1 | -1) => {
    const nowIso = new Date().toISOString();
    const target = expectedItems.find((it) => it.sku === sku);
    if (!target) return;

    if (activeOrder?.manual_packing) {
      const nextQty = Math.max(0, target.scanned_qty + delta);
      if (nextQty === 0) {
        setExpectedItems((prev) => prev.filter((it) => it.sku !== sku));
      } else {
        setExpectedItems((prev) =>
          prev.map((it) => (it.sku === sku ? { ...it, expected_qty: nextQty, scanned_qty: nextQty } : it))
        );
      }
      setScannedLogs((prev) => [
        {
          seq: prev.length + 1,
          sku: target.sku,
          raw_code: target.sku,
          nama_produk: target.nama_produk,
          size: target.size,
          scanned_at: nowIso,
          result: 'manual_adjust',
          note: delta > 0 ? 'Tambah manual (+1)' : nextQty === 0 ? 'Hapus item manual' : 'Kurangi manual (-1)',
        },
        ...prev,
      ]);
      return;
    }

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
      const queuedOfflinePhotos: PendingPackingPhoto[] = [];
      const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;

      for (let idx = 0; idx < files.slice(0, 4).length; idx++) {
        const file = files[idx];
        const compressed = await compressImage(file, 1024, 0.72);
        const fName = `PACK_${activeOrder.order_no}_${Date.now()}_${idx + 1}.webp`;

        if (!onlineNow) {
          queuedOfflinePhotos.push({
            id: `p_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            fileName: fName,
            dataUrl: compressed.dataUrl,
            createdAt: new Date().toISOString(),
          });
          continue;
        }

        const res = await uploadImageToGdrive(compressed.dataUrl, fName, 'Packing Evidence');
        if (res.success && res.url && !res.url.startsWith('data:')) {
          uploaded.push(res.url);
        } else {
          queuedOfflinePhotos.push({
            id: `p_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            fileName: fName,
            dataUrl: compressed.dataUrl,
            createdAt: new Date().toISOString(),
          });
        }
      }

      if (uploaded.length > 0) {
        setPhotoUrls((prev) => [...prev, ...uploaded]);
        onShowToast(`${uploaded.length} foto bukti tersimpan di Google Drive (Packing Evidence)`, 'success');
      }
      if (queuedOfflinePhotos.length > 0) {
        setPendingPhotos((prev) => [...prev, ...queuedOfflinePhotos]);
        onShowToast(
          `${queuedOfflinePhotos.length} foto disimpan di antrean offline (otomatis ke Google Drive saat online)`,
          'warning'
        );
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memproses foto bukti packing', 'error');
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
    if (activeOrder.manual_packing) {
      const hasAnyData =
        expectedItems.length > 0 ||
        photoUrls.length > 0 ||
        pendingPhotos.length > 0 ||
        packingNotes.trim().length > 0;
      if (!hasAnyData) {
        onShowToast('Scan minimal 1 SKU, ambil foto bukti, atau isi catatan sebelum menyimpan.', 'warning');
        return;
      }
    } else if (!overrideStatus && !activeOrder.offline_emergency && !scanProgress.isComplete) {
      const confirmPartial = window.confirm(
        `Baru ${scanProgress.scanned} dari ${scanProgress.expected} pcs yang di-scan. Tetap simpan sebagai SEBAGIAN?`
      );
      if (!confirmPartial) return;
    }

    setIsSavingPacking(true);
    try {
      const { record: saved, queuedOffline } = await saveOrQueueUniversalPackingRecord({
        order: activeOrder,
        stationName,
        operatorName: actorName,
        operatorUsername: session?.username || '',
        startedAt,
        expectedItems,
        scannedLogs: [...scannedLogs].reverse(),
        wrongScanCount,
        photoUrls,
        pendingPhotos,
        notes: packingNotes,
        overrideStatus,
      });

      const wasManualSession = Boolean(activeOrder.manual_packing);
      playSuccessBeep();
      setLastSavedRecord(saved);
      setActiveOrder(null);
      if (wasManualSession) {
        setStationMode('order');
      }
      setExpectedItems([]);
      setScannedLogs([]);
      setWrongScanCount(0);
      setPhotoUrls([]);
      setPendingPhotos([]);
      setPackingNotes('');
      try {
        localStorage.removeItem(PACKING_DRAFT_STORAGE_KEY);
      } catch {}
      setLocalDbMeta(PACKING_DRAFT_PHOTOS_IDB_KEY, null).catch(() => {});

      await refreshOutbox();

      const isOnlineAdvancedToReadyPickup =
        !queuedOffline &&
        saved.status === 'sesuai' &&
        (activeOrder.source === 'shopee' ||
          activeOrder.source === 'tiktok' ||
          activeOrder.source === 'website' ||
          activeOrder.source === 'woocommerce') &&
        (activeOrder.current_status === 'processing' || activeOrder.current_status === 'packed');

      if (queuedOffline) {
        setFeedback({
          type: 'warn',
          msg: `Disimpan ke Antrean Offline: ${saved.packing_no} (${saved.order_no} · ${saved.scanned_qty} pcs). Data & foto Google Drive otomatis terkirim saat sinyal online.`,
        });
        onShowToast(`Paket ${saved.order_no} aman di antrean offline`, 'warning');
      } else {
        setFeedback({
          type: saved.status === 'sesuai' ? 'ok' : 'warn',
          msg:
            `Tersimpan: ${saved.packing_no} (${saved.order_no} · ${saved.scanned_qty}/${saved.expected_qty} pcs · ${formatDurationSec(saved.duration_sec)}) oleh ${saved.operator_name}.` +
            (isOnlineAdvancedToReadyPickup ? ' Pesanan otomatis dipindahkan ke Menunggu Pickup/Drop.' : ''),
        });
        onShowToast(
          isOnlineAdvancedToReadyPickup
            ? `Rekam packing ${saved.packing_no} tersimpan · Pesanan pindah ke Menunggu Pickup/Drop`
            : `Rekam packing ${saved.packing_no} tersimpan`,
          'success'
        );
      }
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
    const outboxRecords = outboxItems.map((item) => ({ ...item.previewRecord, __queuedOffline: true as const }));
    const mergedById = new Map<string, UniversalPackingRecord & { __queuedOffline?: boolean }>();
    for (const r of [...outboxRecords, ...records, ...(serverSearchRecords || [])]) {
      if (!r?.id || mergedById.has(r.id)) continue;
      mergedById.set(r.id, r);
    }
    const combined = Array.from(mergedById.values()).sort((a, b) =>
      String(b.completed_at || b.updated_at || '').localeCompare(String(a.completed_at || a.updated_at || ''))
    );
    return combined.filter((r) => {
      if (filterDate && formatUtcToWibYmd(r.completed_at) !== filterDate) return false;
      if (filterSource !== 'all' && r.source_type !== filterSource) return false;
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      if (!q) return true;
      return partialSearchMatch(
        searchQuery,
        r.packing_no,
        r.order_no,
        r.tracking_no,
        r.handover_no || '',
        r.operator_name,
        r.recipient_name,
        ...r.expected_items.flatMap((it) => [it.sku, it.nama_produk, (it as any).size])
      );
    });
  }, [records, serverSearchRecords, outboxItems, filterDate, filterSource, filterStatus, searchQuery]);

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
          <span
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 ${
              isOnline
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
            {isOnline ? 'Online' : 'Mode Offline'}
          </span>

          {subTab === 'station' && isOnline && (
            <button
              type="button"
              disabled={isWarmingCache}
              onClick={async () => {
                setIsWarmingCache(true);
                try {
                  const res = await warmUniversalOfflineOrdersCache();
                  onShowToast(res.summary, 'success');
                } catch (err: any) {
                  onShowToast(err?.message || 'Gagal menyiapkan cache offline', 'warning');
                } finally {
                  setIsWarmingCache(false);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              title="Simpan daftar pesanan terbaru ke memori HP/PC agar bisa scan tanpa internet"
            >
              {isWarmingCache ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
              <span>{isWarmingCache ? 'Menyiapkan...' : 'Siapkan Offline'}</span>
            </button>
          )}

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

      {/* Offline Outbox Sync Banner */}
      {outboxItems.length > 0 && (
        <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <Clock className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              <b>{outboxItems.length} paket packing</b> tersimpan di antrean offline (menunggu kirim ke server &amp; Google Drive).
            </span>
          </div>
          <button
            type="button"
            disabled={!isOnline || isSyncingOutbox}
            onClick={() => handleSyncOutbox(false)}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {isSyncingOutbox ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{isOnline ? 'Sinkronkan Sekarang' : 'Menunggu Sinyal...'}</span>
          </button>
        </div>
      )}

      {subTab === 'station' ? (
        <div className="space-y-3">
          {showCamera && (
            <div className="sticky top-[52px] lg:top-[56px] z-20 rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-2.5 sm:p-3 shadow-md">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 truncate">
                  {activeOrder
                    ? `Mode Kamera Aktif: Scan Barcode SKU Produk untuk ${activeOrder.order_no}`
                    : stationMode === 'manual'
                      ? 'Mode Kamera Aktif: Scan Barcode Resi / Referensi Paket untuk Mulai Scan Manual'
                      : 'Mode Kamera Aktif: Scan Barcode Resi / No. Pesanan / Label Paket'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCamera(false)}
                  className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Tutup</span>
                </button>
              </div>
              <CameraScanner
                id="universal-packing-cam-reader"
                autoStart={true}
                onScan={(code) => {
                  if (activeOrder) {
                    handleScanSku(code);
                  } else if (stationMode === 'manual') {
                    handleStartManualSession(code);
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
              <div className="flex items-start gap-2 min-w-0 flex-1">
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold">{feedback.msg}</div>
                  {feedback.detail && (
                    <div className="text-[11px] opacity-90 mt-0.5">{feedback.detail}</div>
                  )}
                </div>
              </div>
              {offlineMissCode && !activeOrder && (
                typeof navigator !== 'undefined' && navigator.onLine === false ? (
                  <button
                    type="button"
                    onClick={() => {
                      const ord = createOfflineEmergencyOrder(offlineMissCode);
                      activateOrderForPacking(
                        ord,
                        `Mode Scan Offline aktif untuk "${ord.order_no}". Scan semua SKU fisik di paket; sistem akan mencocokkan ke pesanan asli saat kembali online.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Buka Mode Scan Offline
                  </button>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = linkOrderInput.trim();
                      if (v) handleLinkMissingResiByOrderNo(v);
                    }}
                    className="w-full pt-2 mt-1 border-t border-rose-200/70 dark:border-rose-800/50 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-[11px] font-bold mb-1">
                        Tautkan resi <span className="font-mono">{offlineMissCode}</span> ke No. Pesanan:
                      </div>
                      <input
                        ref={linkOrderInputRef}
                        type="text"
                        value={linkOrderInput}
                        onChange={(e) => setLinkOrderInput(e.target.value)}
                        disabled={isLinkingOrder}
                        placeholder="Scan / ketik No. Pesanan pada label..."
                        className="w-full px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 sm:self-end shrink-0">
                      {offlineMissServerError && (
                        <button
                          type="button"
                          onClick={() => handleLookupOrder(offlineMissCode)}
                          disabled={isLookingUpOrder || isLinkingOrder}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isLookingUpOrder ? 'animate-spin' : ''}`} />
                          <span>Coba Cari Lagi</span>
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={isLinkingOrder || !linkOrderInput.trim()}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {isLinkingOrder ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                        <span>Cari &amp; Tautkan Resi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartManualSession(offlineMissCode, true)}
                        disabled={isLinkingOrder}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        Lanjut Scan Manual
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOfflineMissCode(null);
                          setOfflineMissServerError(null);
                          setLinkOrderInput('');
                          setFeedback(null);
                          setTimeout(() => orderInputRef.current?.focus(), 60);
                        }}
                        disabled={isLinkingOrder}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )
              )}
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

          {/* Rejected / Cancelled / On Hold / Returned order alert card */}
          {rejectedOrderAlert && (
            <div className="p-4 rounded-xl border-2 border-rose-500 bg-rose-50 dark:border-rose-600 dark:bg-rose-950/60 space-y-2.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-black uppercase tracking-wide text-rose-700 dark:text-rose-200">
                        {String(rejectedOrderAlert.order.current_status || '').toLowerCase() === 'hold'
                          ? 'PESANAN ON HOLD / BATAL — JANGAN DI-PACKING!'
                          : String(rejectedOrderAlert.order.current_status || '').toLowerCase() === 'returned'
                            ? 'PESANAN PENGEMBALIAN — JANGAN DI-PACKING!'
                            : 'PESANAN DIBATALKAN — JANGAN DI-PACKING!'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold uppercase">
                        {rejectedOrderAlert.order.status_label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                        {rejectedOrderAlert.order.source_label}
                      </span>
                      {rejectedOrderAlert.order.daily_seq_no ? (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-mono text-[10px] font-extrabold">
                          #{rejectedOrderAlert.order.daily_seq_no}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-rose-900 dark:text-rose-100">
                      <span>
                        No. Pesanan: <b className="font-mono">{rejectedOrderAlert.order.order_no}</b>
                      </span>
                      {rejectedOrderAlert.order.tracking_no ? (
                        <span>
                          Resi: <b className="font-mono">{rejectedOrderAlert.order.tracking_no}</b>
                        </span>
                      ) : null}
                      <span>
                        Customer: <b>{rejectedOrderAlert.order.recipient_name || '-'}</b>
                      </span>
                      <span>
                        Ekspedisi: <b>{rejectedOrderAlert.order.courier_name || '-'}</b>
                      </span>
                    </div>
                    <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
                      <span className="font-bold">Keterangan Batal: </span>
                      <span>
                        {rejectedOrderAlert.order.cancel_reason ||
                          rejectedOrderAlert.order.hold_reason ||
                          rejectedOrderAlert.order.marketplace_status ||
                          'Pesanan sudah dibatalkan di marketplace / sistem.'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                      Pisahkan paket ini &amp; kembalikan barang ke rak gudang. Jangan lanjutkan packing atau serah terima kurir.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRejectedOrderAlert(null);
                    setFeedback(null);
                    orderInputRef.current?.focus();
                  }}
                  className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 text-[11px] font-bold hover:bg-rose-100 dark:hover:bg-rose-900/50 shrink-0 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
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
                  {duplicateAlert.previous.order_no &&
                    duplicateAlert.previous.order_no !== duplicateAlert.order.order_no && (
                      <span className="ml-1 font-semibold">
                        Order pada bukti: <span className="font-mono">{duplicateAlert.previous.order_no}</span>.
                      </span>
                    )}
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
              {/* Mode Toggle: Scan Pesanan | Scan Manual */}
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    setStationMode('order');
                    setFeedback(null);
                  }}
                  className={`px-4 py-2 sm:py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                    stationMode === 'order'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Scan Pesanan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStationMode('manual');
                    setFeedback(null);
                  }}
                  className={`px-4 py-2 sm:py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                    stationMode === 'manual'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Scan Manual
                </button>
              </div>

              {stationMode === 'order' ? (
                <>
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center mx-auto">
                    <ScanBarcode className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="max-w-lg mx-auto">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      1. Scan Resi / No. Pesanan / Label Paket
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Otomatis menarik daftar item &amp; qty dari Shopee, TikTok/Tokopedia, Website, WooCommerce, IG Live, Manual/Alter, hingga Retur Barang.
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
                </>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center mx-auto">
                    <PackageOpen className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="max-w-lg mx-auto">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      Scan Manual (Pendataan &amp; Timestamp Packing)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Catat semua item yang di-packing beserta waktu scan &amp; foto bukti tanpa harus mencocokkan dengan data pesanan tertentu.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleStartManualSession();
                    }}
                    className="max-w-xl mx-auto space-y-3 text-left"
                  >
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {['Umum', 'Shopee', 'TikTok', 'Retur', 'Store', 'Kirim Manual'].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setManualChannelLabel(chip)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                            manualChannelLabel === chip
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="relative">
                        <ScanLine className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          ref={orderInputRef}
                          type="text"
                          value={manualRefCode}
                          onChange={(e) => setManualRefCode(e.target.value)}
                          placeholder="No. Resi / Referensi (opsional, Enter mulai)..."
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl border-2 border-indigo-500/30 focus:border-indigo-600 bg-slate-50 dark:bg-slate-800 font-mono text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        value={manualRecipient}
                        onChange={(e) => setManualRecipient(e.target.value)}
                        placeholder="Penerima / Keterangan paket (opsional)..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isLookingUpOrder}
                      className="w-full px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs"
                    >
                      {isLookingUpOrder ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanBarcode className="w-4 h-4" />}
                      <span>{isLookingUpOrder ? 'Memeriksa Data Pesanan...' : 'Mulai Scan Manual'}</span>
                    </button>
                  </form>
                </>
              )}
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
                        if (
                          (scannedLogs.length > 0 || photoUrls.length > 0 || pendingPhotos.length > 0) &&
                          !window.confirm('Batalkan sesi scan paket ini? Log scan & foto sementara akan dihapus.')
                        ) {
                          return;
                        }
                        setActiveOrder(null);
                        setExpectedItems([]);
                        setScannedLogs([]);
                        setPhotoUrls([]);
                        setPendingPhotos([]);
                        setWrongScanCount(0);
                        setPackingNotes('');
                        setFeedback(null);
                        try {
                          localStorage.removeItem(PACKING_DRAFT_STORAGE_KEY);
                        } catch {}
                        setLocalDbMeta(PACKING_DRAFT_PHOTOS_IDB_KEY, null).catch(() => {});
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-800 dark:text-slate-100">Foto Bukti (Google Drive)</span>
                      <div className="text-[10.5px] text-slate-500">
                        Tersimpan ke folder <b>Packing Evidence</b> di Google Drive
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => cameraPhotoInputRef.current?.click()}
                        disabled={uploadingPhoto}
                        className="h-9 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                        <span>Ambil Foto</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingPhoto}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Galeri</span>
                      </button>
                    </div>
                    <input
                      ref={cameraPhotoInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                  </div>

                  {(photoUrls.length > 0 || pendingPhotos.length > 0) && (
                    <div className="flex flex-wrap gap-2">
                      {photoUrls.map((url, idx) => (
                        <div key={url} className="relative w-16 h-16 rounded-lg overflow-hidden border border-emerald-300 dark:border-emerald-700">
                          <img src={url} alt={`Bukti ${idx + 1}`} className="w-full h-full object-cover" />
                          <span className="absolute bottom-0 inset-x-0 bg-emerald-700/85 text-white text-[8px] font-bold text-center py-0.5">
                            GDrive ✓
                          </span>
                          <button
                            type="button"
                            onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute top-0.5 right-0.5 p-0.5 rounded bg-slate-950/75 text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      {pendingPhotos.map((p) => (
                        <div key={p.id} className="relative w-16 h-16 rounded-lg overflow-hidden border border-amber-300 dark:border-amber-700">
                          <img src={p.dataUrl} alt={p.fileName} className="w-full h-full object-cover" />
                          <span className="absolute bottom-0 inset-x-0 bg-amber-600/90 text-white text-[8px] font-bold text-center py-0.5">
                            Antrean GDrive
                          </span>
                          <button
                            type="button"
                            onClick={() => setPendingPhotos((prev) => prev.filter((it) => it.id !== p.id))}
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
                            <div className="text-slate-700 dark:text-slate-300 font-semibold truncate">
                              {lg.nama_produk}
                              {lg.size && lg.size !== '-' ? ` (${lg.size})` : ''}
                            </div>
                            {lg.note && <div className="text-[10px] text-slate-500">{lg.note}</div>}
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                              lg.result === 'ok'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : lg.result === 'manual_adjust'
                                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                                  : lg.result === 'over_qty'
                                    ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                    : lg.result === 'unregistered_sku'
                                      ? 'bg-orange-50 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300'
                                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {lg.result === 'ok'
                              ? 'Cocok'
                              : lg.result === 'manual_adjust'
                                ? 'Manual'
                                : lg.result === 'over_qty'
                                  ? 'Lebih'
                                  : lg.result === 'unregistered_sku'
                                    ? 'Tak Terdaftar'
                                    : lg.diagnostic_kind === 'wrong_variant'
                                      ? 'Beda Size'
                                      : 'Salah Barang'}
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
                      {activeOrder.manual_packing
                        ? '2. Scan Produk & Catat Timestamp Packing (Scan Manual)'
                        : '2. Scan Produk & Komparasi Item Pesanan'}
                    </div>
                    <div
                      className={`px-2.5 py-1 rounded-full text-xs font-extrabold tabular-nums ${
                        activeOrder.manual_packing || scanProgress.isComplete
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {activeOrder.manual_packing
                        ? `Total Terscan: ${scanProgress.scanned} pcs (${expectedItems.length} SKU)`
                        : `Progres: ${scanProgress.scanned} / ${scanProgress.expected} pcs`}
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
                                  {!activeOrder.manual_packing && (
                                    <span className="text-slate-400"> / {it.expected_qty}</span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleManualAdjustQty(it.sku, 1)}
                                  disabled={!activeOrder.manual_packing && it.scanned_qty >= it.expected_qty}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 disabled:opacity-30 cursor-pointer"
                                  title={activeOrder.manual_packing ? 'Tambah 1' : 'Konfirmasi Manual +1 (bila label SKU rusak)'}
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
                    {!activeOrder.manual_packing ? (
                      <button
                        type="button"
                        onClick={() => handleSavePacking('kendala')}
                        disabled={isSavingPacking}
                        className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <AlertTriangle className="w-4 h-4" />
                        <span>Simpan sebagai Kendala</span>
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Scan Manual: timestamp tiap scan &amp; durasi tercatat otomatis ke Rekap Packing.
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => handleSavePacking()}
                      disabled={isSavingPacking}
                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSavingPacking ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                      <span>
                        {activeOrder.manual_packing
                          ? `Simpan Scan Manual (${scanProgress.scanned} pcs)`
                          : scanProgress.isComplete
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
              {filterDate && (
                <button
                  type="button"
                  onClick={() => setFilterDate('')}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Semua Tanggal
                </button>
              )}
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

          {searchingServer ? (
            <div className="px-3 py-1.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 text-[11px] text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Mencari di seluruh riwayat Scan Packing...</span>
            </div>
          ) : serverSearchRecords !== null ? (
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span>Menampilkan hasil penelusuran riwayat penuh ({filteredRecords.length} data cocok).</span>
            </div>
          ) : null}

          {loadingRekap ? (
            <div className="py-10 text-center text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Memuat rekap packing...
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-10 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500">
              Belum ada data rekap scan packing.
            </div>
          ) : viewMode === 'table' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              {/* MOBILE APP LIST (< md) */}
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map((r) => (
                  <div
                    key={`m_${r.id}`}
                    onClick={() => setSelectedDetail(r)}
                    className="px-3.5 py-3 space-y-2 cursor-pointer active:bg-slate-50 dark:active:bg-slate-800/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[13px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 flex-wrap">
                          <span>{r.packing_no}</span>
                          {(r as any).__queuedOffline && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[9px] font-extrabold">
                              Offline
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                          {formatTimeId(r.completed_at)} · {r.completed_at.slice(0, 10)} · {formatDurationSec(r.duration_sec)}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                          r.status === 'sesuai'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : r.status === 'sebagian'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-slate-900 dark:text-white truncate">{r.order_no}</div>
                        <div className="font-mono text-[11px] text-slate-500 truncate">Resi: {r.tracking_no || '-'}</div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
                          {r.scanned_qty}/{r.expected_qty}
                        </div>
                        {r.wrong_scan_count > 0 && (
                          <div className="text-[10px] text-rose-600 font-bold">{r.wrong_scan_count}x salah</div>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{r.source_label}</span>
                      <span>·</span>
                      <span>{r.operator_name}</span>
                      {r.station_name && (
                        <>
                          <span>·</span>
                          <span>{r.station_name}</span>
                        </>
                      )}
                      {r.handover_no && (
                        <>
                          <span>·</span>
                          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{r.handover_no}</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setSelectedDetail(r)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Detail
                      </button>
                      <button
                        type="button"
                        onClick={() => printUniversalPackingAppealReport(r)}
                        className="h-8 px-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Banding
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* DESKTOP TABLE (>= md) */}
              <div className="hidden md:block overflow-x-auto">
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
                          <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                            <span>{r.packing_no}</span>
                            {(r as any).__queuedOffline && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[9px] font-extrabold">
                                Antrean Offline
                              </span>
                            )}
                          </div>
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
                  {/* MOBILE APP LIST (< sm) */}
                  <div className="block sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedDetail.expected_items.map((it) => (
                      <div key={`m_${it.sku}`} className="px-3 py-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white leading-snug break-words">
                            {it.nama_produk}
                            {it.size && it.size !== '-' && it.size !== 'Default' && (
                              <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded font-mono text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                                {it.size}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">{it.sku}</div>
                        </div>
                        <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0 tabular-nums">
                          {it.check_mode === 'manual_check'
                            ? it.checked_manual
                              ? `${it.expected_qty}/${it.expected_qty} (Manual)`
                              : `0/${it.expected_qty}`
                            : `${it.scanned_qty}/${it.expected_qty}`}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="hidden sm:block">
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
                        <span className="text-slate-700 dark:text-slate-200 font-semibold">
                          {lg.nama_produk}
                          {lg.size && lg.size !== '-' ? ` (${lg.size})` : ''}
                        </span>
                        {lg.note && <div className="text-[10px] text-slate-500 ml-6">{lg.note}</div>}
                      </div>
                      <span className="font-bold shrink-0">
                        {lg.result === 'ok'
                          ? 'Cocok'
                          : lg.result === 'manual_adjust'
                            ? 'Manual'
                            : lg.result === 'over_qty'
                              ? 'Lebih Qty'
                              : lg.result === 'unregistered_sku'
                                ? 'Tak Terdaftar'
                                : 'Salah Barang'}
                      </span>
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
