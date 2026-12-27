import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  ScanBarcode,
  Camera,
  X,
  Trash2,
  Printer,
  AlertTriangle,
  CheckCircle2,
  Truck,
  History,
  RefreshCw,
  Download,
  Search,
  Clock,
  Table2,
  LayoutGrid,
  Eye,
  Copy,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { UserSession, ProductItem } from '../../types';
import { OnlineOrder } from '../../services/onlineFulfilmentService';
import { playSuccessBeep, playErrorBeep } from '../../services/audio';
import { getUserPersonName } from '../../utils/userResolver';
import { isSuperadmin } from '../../services/permissions';
import { CameraScanner } from '../CameraScanner';
import { ResponsiveSelect } from '../common/ResponsiveSelect';
import {
  UniversalOrderRecord,
  UniversalOrderSource,
  UniversalHandoverSession,
  StagedHandoverScanEntry,
  QueuedHandoverSubmission,
  UNIVERSAL_SOURCE_LABELS,
  UNIVERSAL_PACKING_HANDOVER_SQL,
  createOfflineEmergencyOrder,
  lookupUniversalOrderByCode,
  validateOrderForHandover,
  fetchUniversalHandoverSessions,
  searchUniversalHandoverSessions,
  commitOrQueueUniversalHandoverSession,
  getHandoverOutbox,
  syncHandoverOutbox,
  deleteUniversalHandoverSession,
  getUniversalHandoverStorageMode,
} from '../../services/universalFulfilmentScanService';
import {
  formatTimeId,
  formatDateTimeId,
  printUniversalHandoverSJ,
  exportHandoverSessionsToCsv,
} from '../../utils/universalFulfilmentPrint';

export interface UniversalHandoverWorkspaceProps {
  session?: UserSession | null;
  prefetchedOnlineOrders?: OnlineOrder[];
  productCatalog?: ProductItem[];
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onCommitted?: (saved: UniversalHandoverSession) => void;
  compactModalMode?: boolean;
  defaultSubTab?: 'scan' | 'rekap';
  cameraScannerId?: string;
  isVisible?: boolean;
}

const HANDOVER_DRAFT_STORAGE_KEY = 'wms_universal_handover_draft_v1';

interface SavedHandoverDraft {
  subTab: 'scan' | 'rekap';
  stagedEntries: StagedHandoverScanEntry[];
  courierName: string;
  driverName: string;
  vehicleNo: string;
  notes: string;
}

function readInitialHandoverDraft(disabled: boolean): SavedHandoverDraft | null {
  if (disabled || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(HANDOVER_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedHandoverDraft;
  } catch {
    return null;
  }
}

const SOURCE_BADGE_CLASS: Record<UniversalOrderSource, string> = {
  shopee: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800',
  tiktok: 'bg-slate-900 text-white border-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-300',
  website: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  woocommerce: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800',
  lazada: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  ig_live: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/50 dark:text-pink-300 dark:border-pink-800',
  manual_shipment: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  alteration_repair: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  retur_barang: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  internal_request: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/50 dark:text-pink-300 dark:border-pink-800',
  manual_packing: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
};

export const UniversalHandoverWorkspace: React.FC<UniversalHandoverWorkspaceProps> = ({
  session = null,
  prefetchedOnlineOrders,
  productCatalog,
  onShowToast = () => {},
  onCommitted,
  compactModalMode = false,
  defaultSubTab = 'scan',
  cameraScannerId = 'universal-handover-cam-reader',
  isVisible = true,
}) => {
  const actorName = getUserPersonName(
    session?.username || session?.name,
    session?.name || session?.username || 'Admin'
  );
  const userIsAdmin = isSuperadmin(session);
  const initialDraft = useMemo(() => readInitialHandoverDraft(compactModalMode), [compactModalMode]);

  const [subTab, setSubTab] = useState<'scan' | 'rekap'>(initialDraft?.subTab || defaultSubTab);
  const [scanInput, setScanInput] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [outboxItems, setOutboxItems] = useState<QueuedHandoverSubmission[]>([]);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [offlineMissCode, setOfflineMissCode] = useState<string | null>(null);

  const [courierName, setCourierName] = useState(initialDraft?.courierName || '');
  const [driverName, setDriverName] = useState(initialDraft?.driverName || '');
  const [vehicleNo, setVehicleNo] = useState(initialDraft?.vehicleNo || '');
  const [notes, setNotes] = useState(initialDraft?.notes || '');
  const [showCourierMeta, setShowCourierMeta] = useState(!compactModalMode);

  const [stagedEntries, setStagedEntries] = useState<StagedHandoverScanEntry[]>(initialDraft?.stagedEntries || []);
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<{
    code: string;
    list: UniversalOrderRecord[];
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; msg: string } | null>(
    () =>
      initialDraft?.stagedEntries?.length
        ? {
            type: 'warn',
            msg: `Daftar scan serah terima dipulihkan (${initialDraft.stagedEntries.length} paket).`,
          }
        : null
  );
  const [lastSavedSession, setLastSavedSession] = useState<UniversalHandoverSession | null>(null);

  // Rekap state
  const [sessions, setSessions] = useState<UniversalHandoverSession[]>([]);
  const [serverSearchSessions, setServerSearchSessions] = useState<UniversalHandoverSession[] | null>(null);
  const [searchingServer, setSearchingServer] = useState(false);
  const [loadingRekap, setLoadingRekap] = useState(false);
  const [rekapScope, setRekapScope] = useState<'packages' | 'documents'>('packages');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'card' : 'table'
  );
  const [filterDate, setFilterDate] = useState('');
  const [filterSource, setFilterSource] = useState<'all' | UniversalOrderSource>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSessionDetail, setSelectedSessionDetail] = useState<UniversalHandoverSession | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    if (!isVisible && showCamera) {
      setShowCamera(false);
    }
  }, [isVisible, showCamera]);

  useEffect(() => {
    if (isVisible && subTab === 'scan' && !showCamera) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isVisible, subTab, showCamera]);

  useEffect(() => {
    if (compactModalMode || typeof window === 'undefined') return;
    try {
      if (stagedEntries.length === 0 && !courierName && !driverName && !vehicleNo && !notes) {
        localStorage.removeItem(HANDOVER_DRAFT_STORAGE_KEY);
        return;
      }
      const slimEntries = stagedEntries.map((e) => {
        const { raw_online_order: _omit, ...slimOrd } = e.order;
        return { ...e, order: slimOrd };
      });
      localStorage.setItem(
        HANDOVER_DRAFT_STORAGE_KEY,
        JSON.stringify({
          subTab,
          stagedEntries: slimEntries,
          courierName,
          driverName,
          vehicleNo,
          notes,
        } satisfies SavedHandoverDraft)
      );
    } catch {}
  }, [compactModalMode, subTab, stagedEntries, courierName, driverName, vehicleNo, notes]);

  const refreshOutbox = useCallback(async () => {
    const q = await getHandoverOutbox();
    setOutboxItems(q);
    return q;
  }, []);

  const handleSyncOutbox = useCallback(
    async (silent = false) => {
      if (isSyncingOutbox) return;
      setIsSyncingOutbox(true);
      try {
        const res = await syncHandoverOutbox(productCatalog);
        await refreshOutbox();
        if (res.syncedCount > 0) {
          onShowToast(`${res.syncedCount} manifest serah terima offline berhasil disinkronkan!`, 'success');
        } else if (!silent && res.errors.length > 0) {
          onShowToast(`Sebagian gagal sinkron: ${res.errors[0]}`, 'warning');
        }
      } finally {
        setIsSyncingOutbox(false);
      }
    },
    [isSyncingOutbox, productCatalog, refreshOutbox, onShowToast]
  );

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

  const loadRekapSessions = useCallback(async (forceRefresh = false) => {
    setLoadingRekap(true);
    try {
      const list = await fetchUniversalHandoverSessions(forceRefresh);
      setSessions(list);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memuat riwayat serah terima', 'error');
    } finally {
      setLoadingRekap(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    if (subTab === 'rekap') {
      loadRekapSessions(false);
    }
  }, [subTab, loadRekapSessions]);

  // Pencarian & filter tanggal on-demand ke seluruh riwayat Serah Terima Kurir
  useEffect(() => {
    if (subTab !== 'rekap') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3 && !filterDate) {
      setServerSearchSessions(null);
      setSearchingServer(false);
      return;
    }

    let cancelled = false;
    setSearchingServer(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchUniversalHandoverSessions({
          query: trimmed,
          date: filterDate,
          limit: 200,
        });
        if (!cancelled) {
          setServerSearchSessions(res);
        }
      } catch (err: any) {
        if (!cancelled) {
          console.warn('[RekapHandover] Gagal mencari arsip serah terima:', err?.message || err);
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
  }, [subTab, searchQuery, filterDate]);

  const addValidatedOrderToStage = useCallback(
    (order: UniversalOrderRecord, rawCode: string) => {
      if (stagedEntries.some((e) => e.order.uid === order.uid)) {
        playErrorBeep();
        setFeedback({
          type: 'err',
          msg: `Duplikat: Pesanan ${order.order_no} (${order.source_label}) sudah ada di daftar scan.`,
        });
        return;
      }

      const check = validateOrderForHandover(order);
      if (!check.allowed) {
        playErrorBeep();
        setFeedback({ type: 'err', msg: check.reason || `Pesanan ${order.order_no} tidak valid diserahkan.` });
        return;
      }

      const nowIso = new Date().toISOString();
      const entry: StagedHandoverScanEntry = {
        scan_id: `scn_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        scanned_code: rawCode,
        scanned_at: nowIso,
        order,
      };

      playSuccessBeep();
      setStagedEntries((prev) => [entry, ...prev]);
      setLastSavedSession(null);

      if (!courierName && order.courier_name) {
        setCourierName(order.courier_name);
      }

      const jam = formatTimeId(nowIso);
      setFeedback({
        type: check.warning ? 'warn' : 'ok',
        msg: check.warning
          ? `[${jam}] ${check.warning}`
          : `[${jam}] Masuk daftar: ${order.source_label} · ${order.order_no} (${order.tracking_no || 'Tanpa Resi'})`,
      });
    },
    [stagedEntries, courierName]
  );

  const processScannedCode = useCallback(
    async (raw: string) => {
      const clean = String(raw || '').trim();
      if (!clean || scanLockRef.current) return;
      scanLockRef.current = true;
      setIsLookingUp(true);
      setAmbiguousCandidates(null);
      setOfflineMissCode(null);

      try {
        const { bestMatch, candidates } = await lookupUniversalOrderByCode(clean, {
          prefetchedOnlineOrders,
          productCatalog,
        });

        if (!bestMatch) {
          playErrorBeep();
          const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
          setOfflineMissCode(clean);
          setFeedback({
            type: offlineNow ? 'warn' : 'err',
            msg: offlineNow
              ? `Mode Offline: "${clean}" belum ada di cache lokal. Anda dapat menambahkannya ke daftar offline.`
              : `Kode "${clean}" tidak ditemukan di Shopee, TikTok, Website, WooCommerce, IG Live, Manual/Alter, maupun Retur.`,
          });
          return;
        }

        const activeDiffSources = candidates.filter((c) => {
          const st = String(c.current_status || '').toLowerCase();
          return st !== 'handed_over' && st !== 'cancelled' && st !== 'batal' && st !== 'returned' && st !== 'hold';
        });

        if (activeDiffSources.length > 1) {
          const allDistinctSources = new Set(activeDiffSources.map((c) => c.source));
          if (allDistinctSources.size > 1 && activeDiffSources[0].tracking_no !== clean.toUpperCase()) {
            setAmbiguousCandidates({ code: clean, list: activeDiffSources });
            setFeedback({
              type: 'warn',
              msg: `Ditemukan ${activeDiffSources.length} pesanan cocok untuk "${clean}". Pilih pesanan yang dimaksud.`,
            });
            return;
          }
        }

        addValidatedOrderToStage(bestMatch, clean);
      } catch (err: any) {
        playErrorBeep();
        setFeedback({ type: 'err', msg: err?.message || 'Gagal memeriksa kode barcode.' });
      } finally {
        scanLockRef.current = false;
        setIsLookingUp(false);
        if (!showCamera) {
          setTimeout(() => inputRef.current?.focus(), 40);
        }
      }
    },
    [prefetchedOnlineOrders, productCatalog, addValidatedOrderToStage, showCamera]
  );

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = scanInput.trim();
    setScanInput('');
    if (val) processScannedCode(val);
  };

  const handleCommit = async () => {
    if (!stagedEntries.length || isCommitting) return;
    setIsCommitting(true);
    try {
      const { session: saved, syncWarnings, queuedOffline } = await commitOrQueueUniversalHandoverSession({
        entries: stagedEntries,
        courierName,
        driverName,
        vehicleNo,
        notes,
        operatorName: actorName,
        operatorUsername: session?.username || '',
      });

      playSuccessBeep();
      setLastSavedSession(saved);
      setStagedEntries([]);
      setDriverName('');
      setVehicleNo('');
      setNotes('');
      setCourierName('');
      try {
        localStorage.removeItem(HANDOVER_DRAFT_STORAGE_KEY);
      } catch {}
      await refreshOutbox();

      if (queuedOffline) {
        setFeedback({
          type: 'warn',
          msg: `Disimpan ke Antrean Offline: ${saved.handover_no} (${saved.total_packages} paket). Status pesanan & manifest otomatis tersinkron saat online.`,
        });
        onShowToast(`${saved.total_packages} paket serah terima aman di antrean offline`, 'warning');
      } else {
        setFeedback({
          type: syncWarnings.length > 0 ? 'warn' : 'ok',
          msg:
            `Tersimpan: ${saved.handover_no} (${saved.total_packages} paket, ${saved.total_pcs} pcs). Paket marketplace dipindahkan ke Selesai.` +
            (syncWarnings.length > 0 ? ` Catatan: ${syncWarnings.join('; ')}` : ''),
        });
        printUniversalHandoverSJ(saved);
        onShowToast(
          `${saved.total_packages} paket tersimpan di ${saved.handover_no} & membuka cetak Surat Jalan`,
          'success'
        );
      }
      if (onCommitted) onCommitted(saved);
      if (subTab === 'rekap') loadRekapSessions(false);
    } catch (err: any) {
      playErrorBeep();
      onShowToast(err?.message || 'Gagal menyimpan serah terima kurir', 'error');
    } finally {
      setIsCommitting(false);
    }
  };

  const channelSummary = useMemo(() => {
    const counts = new Map<string, { label: string; count: number; pcs: number; source: UniversalOrderSource }>();
    for (const e of stagedEntries) {
      const o = e.order;
      const pcs = o.items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0);
      const prev = counts.get(o.source_label);
      if (prev) {
        prev.count += 1;
        prev.pcs += pcs;
      } else {
        counts.set(o.source_label, { label: o.source_label, count: 1, pcs, source: o.source });
      }
    }
    return Array.from(counts.values());
  }, [stagedEntries]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const mergedById = new Map<string, UniversalHandoverSession>();
    for (const s of [...sessions, ...(serverSearchSessions || [])]) {
      if (!s?.id || mergedById.has(s.id)) continue;
      mergedById.set(s.id, s);
    }
    const combined = Array.from(mergedById.values()).sort((a, b) =>
      String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''))
    );
    return combined.filter((s) => {
      if (filterDate && s.handover_date !== filterDate) return false;
      if (filterSource !== 'all' && !s.items.some((it) => it.source_type === filterSource)) return false;
      if (!q) return true;
      return (
        s.handover_no.toLowerCase().includes(q) ||
        s.courier_name.toLowerCase().includes(q) ||
        s.driver_name.toLowerCase().includes(q) ||
        s.operator_name.toLowerCase().includes(q) ||
        s.items.some(
          (it) =>
            it.order_no.toLowerCase().includes(q) ||
            it.tracking_no.toLowerCase().includes(q) ||
            it.recipient_name.toLowerCase().includes(q)
        )
      );
    });
  }, [sessions, serverSearchSessions, filterDate, filterSource, searchQuery]);

  const flattenedPackages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows: Array<{
      session: UniversalHandoverSession;
      item: UniversalHandoverSession['items'][number];
    }> = [];
    for (const s of filteredSessions) {
      for (const it of s.items) {
        if (filterSource !== 'all' && it.source_type !== filterSource) continue;
        if (
          q &&
          !(
            s.handover_no.toLowerCase().includes(q) ||
            it.order_no.toLowerCase().includes(q) ||
            it.tracking_no.toLowerCase().includes(q) ||
            it.recipient_name.toLowerCase().includes(q) ||
            it.courier_name.toLowerCase().includes(q) ||
            s.operator_name.toLowerCase().includes(q)
          )
        ) {
          continue;
        }
        rows.push({ session: s, item: it });
      }
    }
    rows.sort((a, b) => String(b.item.scanned_at || '').localeCompare(String(a.item.scanned_at || '')));
    return rows;
  }, [filteredSessions, filterSource, searchQuery]);

  const totalStagedPcs = useMemo(
    () =>
      stagedEntries.reduce(
        (sum, e) => sum + e.order.items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0),
        0
      ),
    [stagedEntries]
  );

  const storageMode = getUniversalHandoverStorageMode();

  return (
    <div className="space-y-3.5 text-xs">
      {/* Sub-tab bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setSubTab('scan')}
            className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'scan'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            <span>Scan Serah Terima</span>
            {stagedEntries.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold tabular-nums">
                {stagedEntries.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rekap')}
            className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'rekap'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Rekap Histori & Cetak SJ</span>
          </button>
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-md border font-bold inline-flex items-center gap-1 ${
              isOnline
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
            {isOnline ? 'Online' : 'Mode Offline'}
          </span>
          <span>Cek otomatis: Shopee · TikTok · Website · Woo · IG Live · Manual/Alter · Retur</span>
        </div>
      </div>

      {outboxItems.length > 0 && (
        <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <Clock className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              <b>{outboxItems.length} sesi serah terima</b> menunggu sinkronisasi ke server.
            </span>
          </div>
          <button
            type="button"
            disabled={!isOnline || isSyncingOutbox}
            onClick={() => handleSyncOutbox(false)}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
          >
            {isSyncingOutbox ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{isOnline ? 'Sinkronkan' : 'Offline'}</span>
          </button>
        </div>
      )}

      {subTab === 'scan' ? (
        <div className="space-y-3">
          {/* Scan Input + Camera Toggle (Sticky agar input & kamera aktif tidak ikut ter-scroll naik) */}
          <div
            className={`sticky ${
              compactModalMode ? 'top-0' : 'top-[52px] lg:top-[56px]'
            } z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/80 dark:border-slate-800 p-2.5 shadow-sm space-y-2.5`}
          >
            <form onSubmit={handleScanSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <div className="relative flex-1 min-w-[210px]">
                <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  disabled={isLookingUp || isCommitting}
                  placeholder="Scan No. Resi atau No. Pesanan (semua channel) lalu Enter..."
                  className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {isLookingUp && (
                  <Loader2 className="w-4 h-4 text-indigo-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>

              <button
                type="submit"
                disabled={isLookingUp || !scanInput.trim()}
                className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold shrink-0 min-h-[40px] cursor-pointer disabled:opacity-50"
              >
                Cek & Tambah
              </button>

              <button
                type="button"
                onClick={() => setShowCamera((v) => !v)}
                className={`py-2.5 px-3.5 rounded-xl border font-bold flex items-center gap-1.5 shrink-0 min-h-[40px] cursor-pointer ${
                  showCamera
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {showCamera ? <X className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                <span>{showCamera ? 'Tutup Kamera' : 'Kamera HP'}</span>
              </button>
            </form>

            {/* Optional Mobile Camera Scanner */}
            {showCamera && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-slate-50 dark:bg-slate-900/80 p-2">
                <CameraScanner
                  id={cameraScannerId}
                  autoStart={true}
                  onScan={(code) => {
                    processScannedCode(code);
                  }}
                />
              </div>
            )}
          </div>

          {/* Courier / Driver Metadata (Collapsible) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowCourierMeta((v) => !v)}
              className="w-full px-3.5 py-2 flex items-center justify-between text-left font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-slate-500" />
                <span>Info Kurir & Driver (Opsional untuk Surat Jalan)</span>
                {(courierName || driverName) && (
                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    — {[courierName, driverName].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
              {showCourierMeta ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showCourierMeta && (
              <div className="px-3.5 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="Ekspedisi (otomatis terisi / ketik)"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
                <input
                  type="text"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="Nama Driver / Kurir"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
                <input
                  type="text"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  placeholder="No. Plat Kendaraan"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs uppercase"
                />
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan serah terima..."
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            )}
          </div>

          {/* Ambiguous multiple channel match picker */}
          {ambiguousCandidates && (
            <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 space-y-2">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                Kode <span className="font-mono">{ambiguousCandidates.code}</span> cocok di beberapa sumber pesanan:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ambiguousCandidates.list.map((cand) => (
                  <button
                    key={cand.uid}
                    type="button"
                    onClick={() => {
                      addValidatedOrderToStage(cand, ambiguousCandidates.code);
                      setAmbiguousCandidates(null);
                    }}
                    className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-left hover:border-indigo-500 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${SOURCE_BADGE_CLASS[cand.source]}`}>
                        {cand.source_label}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">{cand.status_label}</span>
                    </div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white mt-1">{cand.order_no}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {cand.recipient_name} · {cand.courier_name}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Feedback banner */}
          {feedback && (
            <div
              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : feedback.type === 'warn'
                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span className="font-semibold">{feedback.msg}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {offlineMissCode && (
                  <button
                    type="button"
                    onClick={() => {
                      const ord = createOfflineEmergencyOrder(offlineMissCode);
                      addValidatedOrderToStage(ord, offlineMissCode);
                      setOfflineMissCode(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    + Tambah Resi Offline
                  </button>
                )}
                {lastSavedSession && (
                  <button
                    type="button"
                    onClick={() => printUniversalHandoverSJ(lastSavedSession)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Ulang SJ
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Live channel chips */}
          {channelSummary.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {channelSummary.map((cs) => (
                <span
                  key={cs.label}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${SOURCE_BADGE_CLASS[cs.source]}`}
                >
                  {cs.label}: <span className="tabular-nums">{cs.count} paket</span> ({cs.pcs} pcs)
                </span>
              ))}
            </div>
          )}

          {/* Staged Package List */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
            <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold text-slate-800 dark:text-slate-100">
              <span>
                Daftar Paket Terscan ({stagedEntries.length} paket · {totalStagedPcs} pcs)
              </span>
              {stagedEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStagedEntries([])}
                  className="text-[11px] text-rose-600 hover:underline font-semibold cursor-pointer"
                >
                  Kosongkan
                </button>
              )}
            </div>

            {stagedEntries.length === 0 ? (
              <div className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                Belum ada paket di-scan. Gunakan scanner barcode atau tombol <b>Kamera HP</b> untuk memindai resi / nomor pesanan dari channel mana saja.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                {stagedEntries.map((entry) => {
                  const ord = entry.order;
                  const pcs = ord.items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0);
                  return (
                    <div
                      key={entry.scan_id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {formatTimeId(entry.scanned_at)}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${SOURCE_BADGE_CLASS[ord.source]}`}>
                            {ord.source_label}
                          </span>
                          {ord.daily_seq_no && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white font-mono text-[10px] font-extrabold">
                              #{ord.daily_seq_no}
                            </span>
                          )}
                          <span className="font-mono font-bold text-slate-900 dark:text-white">{ord.order_no}</span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {ord.tracking_no || 'Tanpa Resi'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {ord.recipient_name || '-'} · {ord.courier_name} · <b>{pcs} pcs</b> · Status asal: {ord.status_label}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStagedEntries((prev) => prev.filter((x) => x.scan_id !== entry.scan_id))}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 shrink-0 cursor-pointer"
                        aria-label="Hapus dari daftar"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Primary Action */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Petugas: <b className="text-slate-800 dark:text-slate-200">{actorName}</b>
            </div>
            <button
              type="button"
              onClick={handleCommit}
              disabled={isCommitting || stagedEntries.length === 0}
              className="py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 min-h-[42px] cursor-pointer"
            >
              {isCommitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
              <span>Simpan, Pindah ke Tunggu Pickup & Cetak SJ ({stagedEntries.length})</span>
            </button>
          </div>
        </div>
      ) : (
        /* REKAP HISTORI SERAH TERIMA KURIR */
        <div className="space-y-3">
          {userIsAdmin && storageMode === 'system_docs' && (
            <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
              <span>
                Riwayat sementara tersimpan di cadangan dokumen cloud. Untuk performa tabel native penuh, jalankan SQL di Supabase B.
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

          {/* Toolbar Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari No. SJ, resi, order, penerima..."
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
              <ResponsiveSelect
                ariaLabel="Filter channel serah terima"
                title="Filter Channel"
                searchable={false}
                value={filterSource}
                defaultValue="all"
                onChange={(val) => setFilterSource(val as any)}
                options={[
                  { value: 'all', label: 'Semua Channel' },
                  ...Object.entries(UNIVERSAL_SOURCE_LABELS).map(([k, lbl]) => ({
                    value: k,
                    label: lbl,
                  })),
                ]}
                desktopWidth={210}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setRekapScope('packages')}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold cursor-pointer ${
                    rekapScope === 'packages'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Per Paket ({flattenedPackages.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRekapScope('documents')}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold cursor-pointer ${
                    rekapScope === 'documents'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Per SJ ({filteredSessions.length})
                </button>
              </div>

              <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-500'
                  }`}
                  title="Tampilan Tabel"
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
                  title="Tampilan Kartu"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => loadRekapSessions(true)}
                disabled={loadingRekap}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingRekap ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Segarkan</span>
              </button>

              <button
                type="button"
                onClick={() => exportHandoverSessionsToCsv(filteredSessions)}
                disabled={filteredSessions.length === 0}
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
              <span>Mencari di seluruh riwayat Serah Terima Kurir...</span>
            </div>
          ) : serverSearchSessions !== null ? (
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span>Menampilkan hasil penelusuran riwayat penuh ({filteredSessions.length} dokumen cocok).</span>
            </div>
          ) : null}

          {loadingRekap ? (
            <div className="py-10 text-center text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Memuat histori serah terima...
            </div>
          ) : rekapScope === 'packages' ? (
            flattenedPackages.length === 0 ? (
              <div className="py-10 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500">
                Belum ada riwayat scan serah terima paket.
              </div>
            ) : viewMode === 'table' ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                {/* MOBILE APP LIST (< md) */}
                <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {flattenedPackages.map(({ session: s, item: it }) => (
                    <div key={`m_${s.id}_${it.scan_id}`} className="px-3.5 py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${SOURCE_BADGE_CLASS[it.source_type]}`}>
                            {it.source_label}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 truncate">
                            {s.handover_no}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                          {formatTimeId(it.scanned_at)} · {s.handover_date}
                        </span>
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-[13px] font-bold text-slate-900 dark:text-white truncate">{it.order_no}</div>
                          <div className="font-mono text-[11px] text-slate-500 truncate">Resi: {it.tracking_no || '-'}</div>
                        </div>
                        <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white shrink-0 tabular-nums">
                          {it.total_pcs} pcs
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {it.courier_name || s.courier_name} · {it.recipient_name || '-'} · {s.operator_name}
                        </div>
                        <button
                          type="button"
                          onClick={() => printUniversalHandoverSJ(s)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          SJ
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* DESKTOP TABLE (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                        <th className="p-2.5">Jam Scan</th>
                        <th className="p-2.5">No. Dokumen SJ</th>
                        <th className="p-2.5">Channel</th>
                        <th className="p-2.5">No. Pesanan & Resi</th>
                        <th className="p-2.5">Ekspedisi</th>
                        <th className="p-2.5">Penerima</th>
                        <th className="p-2.5 text-center">Pcs</th>
                        <th className="p-2.5">Petugas</th>
                        <th className="p-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {flattenedPackages.map(({ session: s, item: it }) => (
                        <tr key={`${s.id}_${it.scan_id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="p-2.5 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            <div>{formatTimeId(it.scanned_at)}</div>
                            <div className="text-[10px] font-normal text-slate-400">{s.handover_date}</div>
                          </td>
                          <td className="p-2.5 font-mono font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                            {s.handover_no}
                          </td>
                          <td className="p-2.5">
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${SOURCE_BADGE_CLASS[it.source_type]}`}>
                              {it.source_label}
                            </span>
                          </td>
                          <td className="p-2.5">
                            <div className="font-mono font-bold text-slate-900 dark:text-white">{it.order_no}</div>
                            <div className="font-mono text-[11px] text-slate-500">{it.tracking_no || '-'}</div>
                          </td>
                          <td className="p-2.5">{it.courier_name || s.courier_name}</td>
                          <td className="p-2.5 max-w-[160px] truncate">{it.recipient_name || '-'}</td>
                          <td className="p-2.5 text-center font-bold tabular-nums">{it.total_pcs}</td>
                          <td className="p-2.5">{s.operator_name}</td>
                          <td className="p-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => printUniversalHandoverSJ(s)}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              SJ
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
                {flattenedPackages.map(({ session: s, item: it }) => (
                  <div
                    key={`${s.id}_${it.scan_id}`}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${SOURCE_BADGE_CLASS[it.source_type]}`}>
                        {it.source_label}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        {formatTimeId(it.scanned_at)} · {s.handover_date}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white">{it.order_no}</div>
                    <div className="font-mono text-[11px] text-slate-500">Resi: {it.tracking_no || '-'}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {it.courier_name} · {it.recipient_name} · <b>{it.total_pcs} pcs</b>
                    </div>
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400">{s.handover_no}</span>
                      <button
                        type="button"
                        onClick={() => printUniversalHandoverSJ(s)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        Cetak SJ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : filteredSessions.length === 0 ? (
            <div className="py-10 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500">
              Belum ada dokumen Surat Jalan serah terima.
            </div>
          ) : viewMode === 'table' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              {/* MOBILE APP LIST (< md) */}
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSessions.map((s) => (
                  <div key={`m_${s.id}`} className="px-3.5 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[13px] font-bold text-indigo-600 dark:text-indigo-400 truncate">
                          {s.handover_no}
                        </div>
                        <div className="font-mono text-[10.5px] text-slate-500 mt-0.5">
                          {formatDateTimeId(s.created_at)}
                        </div>
                      </div>
                      <div className="font-mono text-xs font-extrabold text-slate-900 dark:text-white shrink-0 tabular-nums text-right">
                        {s.total_packages} pkt · {s.total_pcs} pcs
                      </div>
                    </div>

                    <div className="text-xs text-slate-700 dark:text-slate-200">
                      <span className="font-bold">{s.courier_name || '-'}</span>
                      {(s.driver_name || s.vehicle_no) && (
                        <span className="text-slate-500"> · {[s.driver_name, s.vehicle_no].filter(Boolean).join(' · ')}</span>
                      )}
                      <span className="text-slate-400"> · {s.operator_name}</span>
                    </div>

                    {Object.keys(s.channel_summary || {}).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(s.channel_summary || {}).map(([lbl, cnt]) => (
                          <span
                            key={lbl}
                            className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300"
                          >
                            {lbl}: {cnt}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setSelectedSessionDetail(s)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Detail
                      </button>
                      <button
                        type="button"
                        onClick={() => printUniversalHandoverSJ(s)}
                        className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Cetak SJ
                      </button>
                      {userIsAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`Hapus riwayat dokumen ${s.handover_no}?`)) return;
                            await deleteUniversalHandoverSession(s.id, actorName);
                            loadRekapSessions(false);
                            onShowToast(`Dokumen ${s.handover_no} dihapus`, 'success');
                          }}
                          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-rose-600 border border-slate-200 dark:border-slate-700 cursor-pointer"
                          title="Hapus Dokumen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* DESKTOP TABLE (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                      <th className="p-2.5">No. Dokumen SJ</th>
                      <th className="p-2.5">Waktu Simpan</th>
                      <th className="p-2.5">Ekspedisi & Driver</th>
                      <th className="p-2.5">Ringkasan Channel</th>
                      <th className="p-2.5 text-center">Paket / Pcs</th>
                      <th className="p-2.5">Petugas</th>
                      <th className="p-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredSessions.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="p-2.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">{s.handover_no}</td>
                        <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{formatDateTimeId(s.created_at)}</td>
                        <td className="p-2.5">
                          <div className="font-bold">{s.courier_name || '-'}</div>
                          {(s.driver_name || s.vehicle_no) && (
                            <div className="text-[11px] text-slate-500">
                              {[s.driver_name, s.vehicle_no].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5">
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(s.channel_summary || {}).map(([lbl, cnt]) => (
                              <span
                                key={lbl}
                                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold"
                              >
                                {lbl}: {cnt}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-2.5 text-center font-bold tabular-nums">
                          {s.total_packages} pkt · {s.total_pcs} pcs
                        </td>
                        <td className="p-2.5">{s.operator_name}</td>
                        <td className="p-2.5 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => setSelectedSessionDetail(s)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => printUniversalHandoverSJ(s)}
                            className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            Cetak SJ
                          </button>
                          {userIsAdmin && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Hapus riwayat dokumen ${s.handover_no}?`)) return;
                                await deleteUniversalHandoverSession(s.id, actorName);
                                loadRekapSessions(false);
                                onShowToast(`Dokumen ${s.handover_no} dihapus`, 'success');
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Hapus Dokumen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredSessions.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400">{s.handover_no}</span>
                    <span className="font-mono text-[11px] text-slate-500">{formatDateTimeId(s.created_at)}</span>
                  </div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {s.courier_name} · {s.total_packages} paket ({s.total_pcs} pcs)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(s.channel_summary || {}).map(([lbl, cnt]) => (
                      <span key={lbl} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                        {lbl}: {cnt}
                      </span>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSessionDetail(s)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      Detail Paket
                    </button>
                    <button
                      type="button"
                      onClick={() => printUniversalHandoverSJ(s)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      Cetak SJ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Detail Modal for a Handover Document */}
      {selectedSessionDetail && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[88vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-mono">
                  {selectedSessionDetail.handover_no}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {selectedSessionDetail.courier_name} · {formatDateTimeId(selectedSessionDetail.created_at)} · Petugas:{' '}
                  {selectedSessionDetail.operator_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSessionDetail(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 divide-y divide-slate-100 dark:divide-slate-800">
              {selectedSessionDetail.items.map((it, idx) => (
                <div key={it.scan_id || idx} className="py-2 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400 font-bold">{idx + 1}.</span>
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {formatTimeId(it.scanned_at)}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${SOURCE_BADGE_CLASS[it.source_type]}`}>
                        {it.source_label}
                      </span>
                      <span className="font-mono font-bold">{it.order_no}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                      Resi: {it.tracking_no || '-'} · {it.recipient_name}
                    </div>
                  </div>
                  <div className="font-bold shrink-0">{it.total_pcs} pcs</div>
                </div>
              ))}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedSessionDetail(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => printUniversalHandoverSJ(selectedSessionDetail)}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Cetak Tanda Terima SJ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
