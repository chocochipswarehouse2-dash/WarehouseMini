import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  CloudUpload,
  Copy,
  FileSpreadsheet,
  Loader2,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Search,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../../types';
import {
  StoreSjCheckItem,
  StoreSjCheckRecord,
  StoreSjLocalDraftEnvelope,
  buildStoreSjDiscrepancyMessage,
  clearStoreSjLocalDraft,
  computeStoreSjTotals,
  deleteStoreSjCheck,
  doesRecordBelongToStoreSession,
  fetchStoreSjChecksWithOfflineOverlay,
  getPendingStoreSjOfflineCount,
  getPendingStoreSjOfflineMapAsync,
  getStoreSjLocalDraftSync,
  loadAllStoreSjLocalDraftsAsync,
  parseStoreSjFile,
  resolveStoreUsernameHint,
  saveStoreSjCheckOfflineSafe,
  saveStoreSjLocalDraft,
  sendDirectChatToWarehouse,
  syncPendingStoreSjOfflineOutbox,
} from '../../../services/storeServicesHubService';
import { DEFAULT_OUTLETS, getFullStoreName } from '../../../services/gasManualShipment';
import { getStoreCode } from '../../../utils/transactionGenerator';
import { compressImage } from '../../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../../services/gdriveUpload';
import { lookupProductBySku } from '../../../utils/productLookup';
import { playErrorBeep, playSuccessBeep } from '../../../services/audio';
import { getUserPersonName } from '../../../utils/userResolver';
import { CameraScanner } from '../../CameraScanner';
import { ResponsiveSelect, ResponsiveSelectOption } from '../../common/ResponsiveSelect';
import { LastScanSpotlightCard, LastScanSpotlightData } from '../../common/LastScanSpotlightCard';
import { PhotoLightboxModal } from '../PhotoLightboxModal';
import {
  ImportProcessingOverlay,
  ImportProcessingState,
  yieldForPaint,
} from '../../common/ImportProcessingOverlay';

type ItemFilterMode = 'all' | 'terscan' | 'kurang' | 'sesuai' | 'lebih_ekstra';

function sanitizeStoreSjScanCode(raw: string): string {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, '')
    .replace(/^#OUT\s+/i, '')
    .trim()
    .toUpperCase();
}

function formatDisplaySize(size?: string): string {
  const clean = String(size || '').trim();
  if (!clean || clean === '-' || clean.toLowerCase() === 'default') return '-';
  return clean;
}

function isGenericOrWarehouseEndpoint(name?: string): boolean {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return true;
  return (
    clean === 'store' ||
    clean === 'toko' ||
    clean === 'tujuan' ||
    clean.includes('warehouse') ||
    clean.includes('gudang') ||
    clean.includes('pusat')
  );
}

function resolveStoreFromSjGroup(sourceName?: string, destinationName?: string): string {
  if (!isGenericOrWarehouseEndpoint(destinationName)) {
    return getFullStoreName(destinationName || '') || String(destinationName || '').trim();
  }
  if (!isGenericOrWarehouseEndpoint(sourceName)) {
    return getFullStoreName(sourceName || '') || String(sourceName || '').trim();
  }
  return '';
}

function shouldShowSeparateStoreLabel(
  storeName?: string,
  sourceName?: string,
  destinationName?: string
): boolean {
  const cleanStore = String(storeName || '').trim().toLowerCase();
  if (!cleanStore) return false;
  const cleanSource = String(sourceName || '').trim().toLowerCase();
  const cleanDest = String(destinationName || '').trim().toLowerCase();
  return cleanStore !== cleanSource && cleanStore !== cleanDest;
}

function formatTimeShort(): string {
  try {
    return new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

function useIsDesktopMd(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isDesktop;
}

interface StoreSjScanBarProps {
  recordId: string;
  onScan: (rawCode: string) => void;
}

const StoreSjScanBar = memo<StoreSjScanBarProps>(({ recordId, onScan }) => {
  const [localInput, setLocalInput] = useState('');
  const [showCamera, setShowCamera] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const refocusDesktopInput = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, []);

  useEffect(() => {
    setLocalInput('');
    setShowCamera(false);
    refocusDesktopInput();
  }, [recordId, refocusDesktopInput]);

  const submitLiveValue = useCallback(
    (explicitValue?: string) => {
      const liveVal = explicitValue !== undefined ? explicitValue : (inputRef.current?.value ?? localInput);
      const cleaned = sanitizeStoreSjScanCode(liveVal);
      if (!cleaned) return;
      onScan(cleaned);
      if (inputRef.current) inputRef.current.value = '';
      setLocalInput('');
      refocusDesktopInput();
    },
    [localInput, onScan, refocusDesktopInput]
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitLiveValue();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      const liveVal = inputRef.current?.value ?? localInput;
      if (sanitizeStoreSjScanCode(liveVal)) {
        e.preventDefault();
        submitLiveValue(liveVal);
      }
    }
  };

  return (
    <div className="space-y-2">
      <form onSubmit={handleFormSubmit} className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <ScanLine className="w-3.5 h-3.5 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={localInput}
            onChange={(e) => setLocalInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Scan barcode atau ketik SKU lalu Enter/Tab (+1 fisik)"
            autoComplete="off"
            spellCheck={false}
            className="w-full h-10 pl-8 pr-3 text-xs font-mono font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>
        <button
          type="button"
          onClick={() => submitLiveValue()}
          className="h-10 px-3 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
        >
          +1 Scan
        </button>
        <button
          type="button"
          onClick={() => setShowCamera((prev) => !prev)}
          className={`h-10 px-2.5 sm:px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
            showCamera
              ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
          }`}
          title={showCamera ? 'Tutup kamera scanner' : 'Buka kamera HP untuk scan barcode'}
        >
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">{showCamera ? 'Tutup Kamera' : 'Kamera HP'}</span>
        </button>
      </form>

      {showCamera && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-slate-950/95 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-white px-1">
            <span className="text-[11px] font-semibold">
              Arahkan kamera ke barcode produk (tiap terbaca otomatis +1 fisik)
            </span>
            <button
              type="button"
              onClick={() => setShowCamera(false)}
              className="h-7 px-2.5 rounded-md text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="rounded-lg overflow-hidden bg-black max-h-[280px] flex items-center justify-center">
            <CameraScanner
              id="store-sj-check-camera-scanner"
              autoStart={true}
              onScan={onScan}
            />
          </div>
        </div>
      )}
    </div>
  );
});
StoreSjScanBar.displayName = 'StoreSjScanBar';

interface StoreSjRowProps {
  item: StoreSjCheckItem;
  isHighlighted: boolean;
  lastScanSeq?: number;
  lastScanTime?: string;
  onUpdateQty: (sku: string, nextQty: number) => void;
  onRemoveExtra: (sku: string) => void;
}

const StoreSjDesktopRow = memo<StoreSjRowProps>(({
  item,
  isHighlighted,
  lastScanSeq = 0,
  lastScanTime,
  onUpdateQty,
  onRemoveExtra,
}) => {
  const qtySj = Number(item.qty_sj) || 0;
  const qtyFisik = Number(item.qty_fisik) || 0;
  const diff = qtyFisik - qtySj;
  const displaySize = formatDisplaySize(item.size);
  const diffClass =
    diff === 0
      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
      : diff < 0
      ? 'text-rose-700 dark:text-rose-400 font-extrabold'
      : 'text-amber-700 dark:text-amber-400 font-extrabold';

  const highlightTone = item.is_extra
    ? 'border-l-4 border-l-rose-500 bg-rose-50/75 dark:bg-rose-950/35'
    : diff > 0
    ? 'border-l-4 border-l-amber-500 bg-amber-50/75 dark:bg-amber-950/35'
    : diff === 0
    ? 'border-l-4 border-l-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35'
    : 'border-l-4 border-l-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40';

  const badgeTone = item.is_extra
    ? 'bg-rose-600 text-white'
    : diff > 0
    ? 'bg-amber-500 text-white'
    : diff === 0
    ? 'bg-emerald-600 text-white'
    : 'bg-indigo-600 text-white';

  return (
    <tr
      className={
        isHighlighted
          ? highlightTone
          : item.is_extra
          ? 'bg-rose-50/35 dark:bg-rose-950/20 hover:bg-rose-50/60 dark:hover:bg-rose-950/35'
          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
      }
    >
      <td className="py-2 pl-2 pr-3 font-mono font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
        <span>{item.sku}</span>
        {item.is_extra && (
          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-sans font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            Ekstra
          </span>
        )}
        {isHighlighted && lastScanSeq > 0 && (
          <span
            key={lastScanSeq}
            className={`wms-scan-flash ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-sans font-extrabold ${badgeTone}`}
          >
            <span>Baru Discan</span>
            {lastScanTime ? <span className="font-mono font-semibold opacity-90">{lastScanTime}</span> : null}
          </span>
        )}
      </td>
      <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-100">
        {item.nama_produk}
      </td>
      <td className="py-2 pr-3 text-center text-slate-600 dark:text-slate-300">
        {displaySize}
      </td>
      <td className="py-2 pr-3 text-right font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
        {qtySj}
      </td>
      <td className="py-2 pr-3">
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => onUpdateQty(item.sku, qtyFisik - 1)}
            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={`Kurangi qty ${item.sku}`}
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="number"
            min={0}
            value={qtyFisik}
            onChange={(e) => onUpdateQty(item.sku, Number(e.target.value))}
            className="w-14 h-7 text-center font-mono font-bold text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => onUpdateQty(item.sku, qtyFisik + 1)}
            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={`Tambah qty ${item.sku}`}
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </td>
      <td className={`py-2 pr-2 text-right font-mono tabular-nums whitespace-nowrap ${diffClass}`}>
        <div className="inline-flex items-center justify-end gap-1.5">
          <span>{diff === 0 ? 'Sesuai' : diff > 0 ? `+${diff}` : String(diff)}</span>
          {item.is_extra && (
            <button
              type="button"
              onClick={() => onRemoveExtra(item.sku)}
              className="w-6 h-6 rounded border border-rose-200 dark:border-rose-800 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/60 inline-flex items-center justify-center cursor-pointer"
              title="Hapus item ekstra dari daftar"
              aria-label={`Hapus item ekstra ${item.sku}`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
});
StoreSjDesktopRow.displayName = 'StoreSjDesktopRow';

const StoreSjMobileCard = memo<StoreSjRowProps>(({
  item,
  isHighlighted,
  lastScanSeq = 0,
  lastScanTime,
  onUpdateQty,
  onRemoveExtra,
}) => {
  const qtySj = Number(item.qty_sj) || 0;
  const qtyFisik = Number(item.qty_fisik) || 0;
  const diff = qtyFisik - qtySj;
  const displaySize = formatDisplaySize(item.size);
  const diffClass =
    diff === 0
      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
      : diff < 0
      ? 'text-rose-700 dark:text-rose-400 font-extrabold'
      : 'text-amber-700 dark:text-amber-400 font-extrabold';

  const highlightTone = item.is_extra
    ? 'border-l-4 border-l-rose-500 bg-rose-50/75 dark:bg-rose-950/35'
    : diff > 0
    ? 'border-l-4 border-l-amber-500 bg-amber-50/75 dark:bg-amber-950/35'
    : diff === 0
    ? 'border-l-4 border-l-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35'
    : 'border-l-4 border-l-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40';

  const badgeTone = item.is_extra
    ? 'bg-rose-600 text-white'
    : diff > 0
    ? 'bg-amber-500 text-white'
    : diff === 0
    ? 'bg-emerald-600 text-white'
    : 'bg-indigo-600 text-white';

  return (
    <div
      className={`p-3 space-y-2 ${
        isHighlighted
          ? highlightTone
          : item.is_extra
          ? 'bg-rose-50/35 dark:bg-rose-950/20'
          : 'bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
            {item.nama_produk}
            {displaySize !== '-' ? (
              <span className="ml-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                [{displaySize}]
              </span>
            ) : null}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>{item.sku}</span>
            {item.is_extra && (
              <span className="font-sans font-bold text-rose-700 dark:text-rose-400">· Ekstra (Di Luar SJ)</span>
            )}
            {isHighlighted && lastScanSeq > 0 && (
              <span
                key={lastScanSeq}
                className={`wms-scan-flash inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-sans font-extrabold ${badgeTone}`}
              >
                <span>Baru Discan</span>
                {lastScanTime ? <span className="font-mono font-semibold opacity-90">{lastScanTime}</span> : null}
              </span>
            )}
          </div>
        </div>
        <span className={`shrink-0 font-mono text-xs tabular-nums ${diffClass}`}>
          {diff === 0 ? 'Sesuai' : diff > 0 ? `+${diff}` : String(diff)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Qty SJ: <strong className="font-mono text-slate-800 dark:text-slate-100">{qtySj}</strong>
          </span>
          {item.is_extra && (
            <button
              type="button"
              onClick={() => onRemoveExtra(item.sku)}
              className="h-7 px-2 rounded-md border border-rose-200 dark:border-rose-800 text-[10px] font-semibold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hapus</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateQty(item.sku, qtyFisik - 1)}
            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 cursor-pointer"
            aria-label="Kurangi qty fisik"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <input
            type="number"
            min={0}
            value={qtyFisik}
            onChange={(e) => onUpdateQty(item.sku, Number(e.target.value))}
            className="w-14 h-9 text-center font-mono font-bold text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => onUpdateQty(item.sku, qtyFisik + 1)}
            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 cursor-pointer"
            aria-label="Tambah qty fisik"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
});
StoreSjMobileCard.displayName = 'StoreSjMobileCard';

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
  const isDesktop = useIsDesktopMd();
  const [records, setRecords] = useState<StoreSjCheckRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProcessingState | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [sendingChatId, setSendingChatId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [pendingOutboxIds, setPendingOutboxIds] = useState<Set<string>>(() => new Set());
  const [localDraftMap, setLocalDraftMap] = useState<Record<string, StoreSjLocalDraftEnvelope>>({});

  const [activeRecord, setActiveRecord] = useState<StoreSjCheckRecord | null>(null);
  const activeRecordRef = useRef<StoreSjCheckRecord | null>(null);
  activeRecordRef.current = activeRecord;

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const scanSeqCounterRef = useRef<number>(0);
  const [scanOrderBySku, setScanOrderBySku] = useState<Record<string, number>>({});
  const [sortByRecentScan, setSortByRecentScan] = useState<boolean>(true);
  const [lastScanFeedback, setLastScanFeedback] = useState<LastScanSpotlightData | null>(null);
  const [itemFilterMode, setItemFilterMode] = useState<ItemFilterMode>('all');
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const deferredItemSearch = useDeferredValue(itemSearchQuery);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [searchList, setSearchList] = useState('');
  const deferredSearchList = useDeferredValue(searchList);
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [selectedImportStore, setSelectedImportStore] = useState<string>(() => {
    if (isStoreUser && userAssignedStore) return userAssignedStore;
    if (isStoreUser) return getFullStoreName(session?.store_name || session?.store_code || '') || '';
    return 'AUTO';
  });
  const [lightboxPhotos, setLightboxPhotos] = useState<{ urls: string[]; index: number } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const itemsListAnchorRef = useRef<HTMLDivElement>(null);
  const catalogRef = useRef<ProductItem[]>(productCatalog);
  catalogRef.current = productCatalog;
  const didAutoSyncOnMountRef = useRef(false);

  const refreshLocalOfflineMetadata = useCallback(async () => {
    const [drafts, outboxMap] = await Promise.all([
      loadAllStoreSjLocalDraftsAsync().catch(() => ({} as Record<string, StoreSjLocalDraftEnvelope>)),
      getPendingStoreSjOfflineMapAsync().catch(() => new Map<string, StoreSjCheckRecord>()),
    ]);
    setLocalDraftMap(drafts);
    setPendingOutboxIds(new Set<string>(outboxMap.keys()));
  }, []);

  const loadData = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [{ items, pendingOutboxIds: outboxIds }, drafts] = await Promise.all([
        fetchStoreSjChecksWithOfflineOverlay(force),
        loadAllStoreSjLocalDraftsAsync().catch(() => ({} as Record<string, StoreSjLocalDraftEnvelope>)),
      ]);
      setRecords(items);
      setPendingOutboxIds(outboxIds);
      setLocalDraftMap(drafts);
      if (force && typeof navigator !== 'undefined' && navigator.onLine === false) {
        onShowToast('Perangkat sedang offline — menampilkan data yang tersimpan di perangkat.', 'info');
      }
    } catch {
      onShowToast('Gagal memuat daftar pengecekan surat jalan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  const handleSyncOfflineQueue = useCallback(async (silent = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (!silent) {
        onShowToast('Perangkat masih offline. Sambungkan internet untuk menyinkronkan data.', 'warning');
      }
      return;
    }
    setIsSyncingOffline(true);
    try {
      const res = await syncPendingStoreSjOfflineOutbox();
      await refreshLocalOfflineMetadata();
      if (res.synced > 0) {
        await loadData(false);
        onShowToast(
          `${res.synced} dokumen Cek SJ offline berhasil disinkronkan ke server.${
            res.remaining > 0 ? ` (${res.remaining} menunggu dicoba ulang)` : ''
          }`,
          'success'
        );
      } else if (!silent && res.failed > 0) {
        onShowToast('Sebagian dokumen belum dapat dikirim ke server. Coba beberapa saat lagi.', 'warning');
      } else if (!silent && res.remaining === 0) {
        onShowToast('Semua data Cek SJ sudah tersinkronisasi.', 'info');
      }
    } finally {
      setIsSyncingOffline(false);
    }
  }, [onShowToast, loadData, refreshLocalOfflineMetadata]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Listen status koneksi online/offline & event perubahan antrean offline
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (getPendingStoreSjOfflineCount() > 0) {
        void handleSyncOfflineQueue(true);
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      void refreshLocalOfflineMetadata();
    };
    const onQueueUpdated = () => {
      void refreshLocalOfflineMetadata();
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('wms_store_sj_offline_queue_updated', onQueueUpdated);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('wms_store_sj_offline_queue_updated', onQueueUpdated);
    };
  }, [handleSyncOfflineQueue, refreshLocalOfflineMetadata]);

  // Sekali saat mount: jika sedang online & ada sisa antrean offline dari sesi sebelumnya, otomatis sinkronkan
  useEffect(() => {
    if (didAutoSyncOnMountRef.current) return;
    didAutoSyncOnMountRef.current = true;
    if (typeof navigator !== 'undefined' && navigator.onLine && getPendingStoreSjOfflineCount() > 0) {
      void handleSyncOfflineQueue(true);
    }
  }, [handleSyncOfflineQueue]);

  // Guard beforeunload saat ada perubahan scan yang belum diklik Simpan
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activeRecordRef.current && hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = 'Perubahan scan belum disimpan ke server. Draft lokal tersimpan di perangkat, yakin ingin menutup?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (userAssignedStore) setSelectedImportStore(userAssignedStore);
  }, [userAssignedStore]);

  useEffect(() => {
    if (focusedQuery && focusedQuery.trim()) {
      setActiveRecord(null);
      activeRecordRef.current = null;
      setStoreFilter('ALL');
      setSearchList(focusedQuery.trim());
    }
  }, [focusedQuery, focusToken]);

  const outletSelectOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      { value: 'AUTO', label: 'Store: Auto dari SJ' },
      ...DEFAULT_OUTLETS.map((o) => ({ value: o.nama, label: o.nama })),
    ],
    []
  );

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

  const storeFilterOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      { value: 'ALL', label: 'Semua Store' },
      ...availableStores.map((st) => ({ value: st, label: st })),
    ],
    [availableStores]
  );

  const commitActiveRecord = useCallback((nextRecord: StoreSjCheckRecord, markUnsaved = true) => {
    activeRecordRef.current = nextRecord;
    setActiveRecord(nextRecord);
    if (markUnsaved) {
      setHasUnsavedChanges(true);
      const savedAt = new Date().toISOString();
      setLocalDraftMap((prev) => ({
        ...prev,
        [nextRecord.id]: { record: nextRecord, savedAt },
      }));
      void saveStoreSjLocalDraft(nextRecord);
    }
  }, []);

  const handleOpenRecord = useCallback(
    (rec: StoreSjCheckRecord) => {
      const idbDraft = localDraftMap[rec.id];
      const lsDraft = getStoreSjLocalDraftSync(rec.id);
      const idbTs = idbDraft?.savedAt ? new Date(idbDraft.savedAt).getTime() : 0;
      const lsTs = lsDraft?.savedAt ? new Date(lsDraft.savedAt).getTime() : 0;
      const bestDraft = lsTs > idbTs ? lsDraft : idbDraft || lsDraft;

      const serverTs = rec.updated_at ? new Date(rec.updated_at).getTime() : 0;
      const draftTs = bestDraft?.savedAt ? new Date(bestDraft.savedAt).getTime() : 0;

      if (bestDraft && draftTs > serverTs) {
        activeRecordRef.current = bestDraft.record;
        setActiveRecord(bestDraft.record);
        setHasUnsavedChanges(true);
        onShowToast(
          `Draft scan lokal SJ ${rec.no_sj} dipulihkan. Jangan lupa klik Simpan.`,
          'info'
        );
      } else {
        activeRecordRef.current = rec;
        setActiveRecord(rec);
        setHasUnsavedChanges(false);
      }

      scanSeqCounterRef.current = 0;
      setScanOrderBySku({});
      setLastScanFeedback(null);
      setItemFilterMode('all');
      setItemSearchQuery('');
      setConfirmResetOpen(false);
    },
    [onShowToast, localDraftMap]
  );

  const handleBackToList = useCallback(() => {
    const current = activeRecordRef.current;
    if (current) {
      setRecords((prev) => prev.map((r) => (r.id === current.id ? current : r)));
    }
    activeRecordRef.current = null;
    setActiveRecord(null);
    scanSeqCounterRef.current = 0;
    setScanOrderBySku({});
    setLastScanFeedback(null);
    setConfirmResetOpen(false);
  }, []);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const lockedStoreForUser =
      isStoreUser && userAssignedStore
        ? userAssignedStore
        : isStoreUser
        ? getFullStoreName(session?.store_name || session?.store_code || '') || 'Store'
        : '';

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
      const detectedStores = new Set<string>();
      let queuedCount = 0;
      const queuedIds: string[] = [];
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
          const resolvedOwnerRaw = lockedStoreForUser
            ? lockedStoreForUser
            : selectedImportStore && selectedImportStore !== 'AUTO'
            ? selectedImportStore
            : resolveStoreFromSjGroup(g.source_name, g.destination_name) || g.destination_name || 'Store';
          const resolvedOwnerStore = getFullStoreName(resolvedOwnerRaw) || resolvedOwnerRaw.trim();
          detectedStores.add(resolvedOwnerStore);

          const totals = computeStoreSjTotals(g.items);
          const nowIso = new Date().toISOString();
          const rec: StoreSjCheckRecord = {
            id: `ssj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            no_sj: g.no_sj,
            tanggal_sj: g.tanggal_sj,
            store_name: resolvedOwnerStore,
            store_code: getStoreCode(resolvedOwnerStore) || '',
            source_name: g.source_name,
            destination_name: g.destination_name || resolvedOwnerStore,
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
          const saveRes = await saveStoreSjCheckOfflineSafe(rec);
          if (saveRes.mode === 'queued_offline') {
            queuedCount += 1;
            queuedIds.push(saveRes.record.id);
          }
          created.push(saveRes.record);
        }
      }

      if (created.length > 0) {
        setRecords((prev) => [...created, ...prev]);
        if (queuedIds.length > 0) {
          setPendingOutboxIds((prev) => {
            const next = new Set(prev);
            queuedIds.forEach((id) => next.add(id));
            return next;
          });
        }
        activeRecordRef.current = created[0];
        setActiveRecord(created[0]);
        setHasUnsavedChanges(false);
        scanSeqCounterRef.current = 0;
        setScanOrderBySku({});
        setLastScanFeedback(null);
        setItemFilterMode('all');
        setItemSearchQuery('');
        if (queuedCount > 0) {
          onShowToast(
            `${created.length} dokumen SJ berhasil diimpor & tersimpan aman offline (${queuedCount} menunggu sinkronisasi saat internet pulih).`,
            'warning'
          );
        } else if (detectedStores.size > 1) {
          onShowToast(
            `${created.length} dokumen Surat Jalan berhasil diimpor (${detectedStores.size} store terdeteksi otomatis).`,
            'success'
          );
        } else {
          const singleStoreName = Array.from(detectedStores)[0] || 'Store';
          onShowToast(
            `${created.length} dokumen Surat Jalan berhasil diimpor dan bersifat private untuk ${singleStoreName}.`,
            'success'
          );
        }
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

  const handleScanSkuCode = useCallback(
    (rawCode: string) => {
      const current = activeRecordRef.current;
      if (!current) return;
      const cleanSku = sanitizeStoreSjScanCode(rawCode);
      if (!cleanSku) return;

      const existingIdx = current.items.findIndex(
        (it) => it.sku.trim().toUpperCase() === cleanSku
      );
      const nowTime = formatTimeShort();
      scanSeqCounterRef.current += 1;
      const nextSeq = scanSeqCounterRef.current;
      let nextItems: StoreSjCheckItem[];
      let feedback: LastScanSpotlightData;

      if (existingIdx >= 0) {
        const target = current.items[existingIdx];
        const nextQty = (Number(target.qty_fisik) || 0) + 1;
        const qtySj = Number(target.qty_sj) || 0;
        const displaySize = formatDisplaySize(target.size);

        nextItems = current.items.map((it, idx) =>
          idx === existingIdx ? { ...it, qty_fisik: nextQty } : it
        );

        if (target.is_extra) {
          playErrorBeep();
          onShowToast(
            `SKU ${target.sku} (${target.nama_produk}) tidak ada di SJ — tercatat sebagai Ekstra (Fisik: ${nextQty}).`,
            'warning'
          );
          feedback = {
            seq: nextSeq,
            sku: target.sku,
            nama_produk: target.nama_produk,
            size: displaySize,
            qty_sj: 0,
            qty_scan: nextQty,
            status: 'extra',
            timestamp: nowTime,
          };
        } else if (nextQty > qtySj) {
          const diff = nextQty - qtySj;
          playErrorBeep();
          onShowToast(
            `SKU ${target.sku} (${target.nama_produk}) melebihi Qty SJ (SJ: ${qtySj}, Fisik: ${nextQty}, Lebih +${diff}).`,
            'warning'
          );
          feedback = {
            seq: nextSeq,
            sku: target.sku,
            nama_produk: target.nama_produk,
            size: displaySize,
            qty_sj: qtySj,
            qty_scan: nextQty,
            status: 'over',
            timestamp: nowTime,
          };
        } else {
          playSuccessBeep();
          feedback = {
            seq: nextSeq,
            sku: target.sku,
            nama_produk: target.nama_produk,
            size: displaySize,
            qty_sj: qtySj,
            qty_scan: nextQty,
            status: nextQty === qtySj ? 'complete' : 'progress',
            timestamp: nowTime,
          };
        }
      } else {
        const cat = lookupProductBySku(cleanSku, catalogRef.current);
        const resolvedName = String((cat?.found && cat.nama_produk) || cleanSku);
        const rawSize = String((cat?.found && cat.size) || '').trim();
        const displaySize = formatDisplaySize(rawSize);

        nextItems = [
          {
            sku: cleanSku,
            nama_produk: resolvedName,
            size: displaySize !== '-' ? displaySize : undefined,
            qty_sj: 0,
            qty_fisik: 1,
            is_extra: true,
          },
          ...current.items,
        ];
        playErrorBeep();
        onShowToast(
          `SKU ${cleanSku} (${resolvedName}) tidak ada di SJ — dicatat sebagai item Ekstra (+1).`,
          'warning'
        );
        feedback = {
          seq: nextSeq,
          sku: cleanSku,
          nama_produk: resolvedName,
          size: displaySize,
          qty_sj: 0,
          qty_scan: 1,
          status: 'extra',
          timestamp: nowTime,
        };
      }

      const totals = computeStoreSjTotals(nextItems);
      const nextRecord: StoreSjCheckRecord = {
        ...current,
        items: nextItems,
        ...totals,
      };
      setScanOrderBySku((prev) => ({ ...prev, [cleanSku]: nextSeq }));
      commitActiveRecord(nextRecord, true);
      setLastScanFeedback(feedback);
    },
    [onShowToast, commitActiveRecord]
  );

  const handleUpdateQtyFisik = useCallback(
    (sku: string, nextQty: number) => {
      const current = activeRecordRef.current;
      if (!current) return;
      const target = current.items.find((it) => it.sku === sku);
      if (!target) return;

      const clean = Math.max(0, Math.round(nextQty) || 0);
      const prevQty = Number(target.qty_fisik) || 0;
      const qtySj = Number(target.qty_sj) || 0;

      let nextItems: StoreSjCheckItem[];
      let removedExtra = false;
      if (target.is_extra && clean <= 0) {
        nextItems = current.items.filter((it) => it.sku !== sku);
        removedExtra = true;
        onShowToast(`Item ekstra ${sku} dihapus dari daftar.`, 'info');
      } else {
        nextItems = current.items.map((it) =>
          it.sku === sku ? { ...it, qty_fisik: clean } : it
        );
        if (clean > prevQty) {
          if (target.is_extra) {
            playErrorBeep();
            onShowToast(
              `SKU ${target.sku} tidak ada di SJ — tercatat sebagai Ekstra (Fisik: ${clean}).`,
              'warning'
            );
          } else if (clean > qtySj) {
            playErrorBeep();
            onShowToast(
              `SKU ${target.sku} melebihi Qty SJ (SJ: ${qtySj}, Fisik: ${clean}, Lebih +${clean - qtySj}).`,
              'warning'
            );
          }
        }
      }

      const totals = computeStoreSjTotals(nextItems);
      commitActiveRecord({ ...current, items: nextItems, ...totals }, true);

      // Keep spotlight synced WITHOUT changing scanOrderBySku so rows never jump on manual +/-
      setLastScanFeedback((prev) => {
        if (!prev || prev.sku !== sku) return prev;
        if (removedExtra) return null;
        return {
          ...prev,
          qty_scan: clean,
          status: target.is_extra
            ? 'extra'
            : clean > qtySj
            ? 'over'
            : clean === qtySj
            ? 'complete'
            : 'progress',
        };
      });
    },
    [onShowToast, commitActiveRecord]
  );

  const handleUndoLastScan = useCallback(
    (scan: LastScanSpotlightData) => {
      handleUpdateQtyFisik(scan.sku, Math.max(0, scan.qty_scan - 1));
    },
    [handleUpdateQtyFisik]
  );

  const handleRemoveExtraItem = useCallback(
    (sku: string) => {
      const current = activeRecordRef.current;
      if (!current) return;
      const nextItems = current.items.filter((it) => it.sku !== sku);
      const totals = computeStoreSjTotals(nextItems);
      commitActiveRecord({ ...current, items: nextItems, ...totals }, true);
      setLastScanFeedback((prev) => (prev && prev.sku === sku ? null : prev));
      onShowToast(`Item ekstra ${sku} dihapus.`, 'info');
    },
    [onShowToast, commitActiveRecord]
  );

  const handleSetAllMatch = useCallback(() => {
    const current = activeRecordRef.current;
    if (!current) return;
    const nextItems = current.items.map((it) =>
      it.is_extra ? it : { ...it, qty_fisik: it.qty_sj }
    );
    const totals = computeStoreSjTotals(nextItems);
    commitActiveRecord({ ...current, items: nextItems, ...totals }, true);
  }, [commitActiveRecord]);

  const handleResetAllScans = useCallback(() => {
    const current = activeRecordRef.current;
    if (!current) return;
    const nextItems = current.items
      .filter((it) => !it.is_extra)
      .map((it) => ({ ...it, qty_fisik: 0 }));
    const totals = computeStoreSjTotals(nextItems);
    commitActiveRecord({ ...current, items: nextItems, ...totals }, true);
    scanSeqCounterRef.current = 0;
    setScanOrderBySku({});
    setLastScanFeedback(null);
    setConfirmResetOpen(false);
    onShowToast(
      `Data scan SJ ${current.no_sj} berhasil direset ke 0. Klik Simpan untuk memperbarui data di server.`,
      'info'
    );
  }, [onShowToast, commitActiveRecord]);

  const handleNotesChange = useCallback(
    (notes: string) => {
      const current = activeRecordRef.current;
      if (!current) return;
      commitActiveRecord({ ...current, notes }, true);
    },
    [commitActiveRecord]
  );

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const current = activeRecordRef.current;
    if (!current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onShowToast('Unggah foto ke Google Drive membutuhkan koneksi internet. Lanjutkan scan dulu, lalu unggah foto saat online.', 'warning');
      if (photoInputRef.current) photoInputRef.current.value = '';
      return;
    }
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        // Kompresi kualitas sedang (1440px, quality 0.78) agar teks pada foto SJ / hangtag tetap tajam & mudah dibaca
        const compressed = await compressImage(f, 1440, 0.78);
        const safeNoSj = current.no_sj.replace(/[^a-zA-Z0-9_-]/g, '_');
        const ext = compressed.format === 'image/webp' ? 'webp' : 'jpg';
        const fname = `StoreSJ_${current.store_code || 'STR'}_${safeNoSj}_${Date.now()}_${i + 1}.${ext}`;
        const res = await uploadImageToGdrive(compressed.dataUrl, fname, 'Store_Cek_SJ');
        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          onShowToast(res.error || `Gagal unggah foto ${f.name} ke Google Drive.`, 'error');
        }
      }

      if (uploadedUrls.length > 0) {
        const latest = activeRecordRef.current || current;
        const updated: StoreSjCheckRecord = {
          ...latest,
          photo_urls: [...(latest.photo_urls || []), ...uploadedUrls],
          updated_at: new Date().toISOString(),
        };
        const saveRes = await saveStoreSjCheckOfflineSafe(updated);
        activeRecordRef.current = saveRes.record;
        setActiveRecord(saveRes.record);
        setRecords((prev) => prev.map((r) => (r.id === saveRes.record.id ? saveRes.record : r)));
        setLocalDraftMap((prev) => {
          const next = { ...prev };
          delete next[saveRes.record.id];
          return next;
        });
        if (saveRes.mode === 'queued_offline') {
          setPendingOutboxIds((prev) => new Set(prev).add(saveRes.record.id));
          onShowToast(`${uploadedUrls.length} foto terunggah ke Drive; dokumen menunggu sinkronisasi saat koneksi stabil.`, 'warning');
        } else {
          setPendingOutboxIds((prev) => {
            const next = new Set(prev);
            next.delete(saveRes.record.id);
            return next;
          });
          onShowToast(`${uploadedUrls.length} foto dokumentasi tersimpan ke Google Drive.`, 'success');
        }
        setHasUnsavedChanges(false);
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memproses foto dokumentasi.', 'error');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async (urlToRemove: string) => {
    const prevRecord = activeRecordRef.current;
    if (!prevRecord) return;
    const updated: StoreSjCheckRecord = {
      ...prevRecord,
      photo_urls: (prevRecord.photo_urls || []).filter((u) => u !== urlToRemove),
      updated_at: new Date().toISOString(),
    };
    activeRecordRef.current = updated;
    setActiveRecord(updated);
    try {
      const saveRes = await saveStoreSjCheckOfflineSafe(updated);
      activeRecordRef.current = saveRes.record;
      setActiveRecord(saveRes.record);
      setRecords((prev) => prev.map((r) => (r.id === saveRes.record.id ? saveRes.record : r)));
      setLocalDraftMap((prev) => {
        const next = { ...prev };
        delete next[saveRes.record.id];
        return next;
      });
      if (saveRes.mode === 'queued_offline') {
        setPendingOutboxIds((prev) => new Set(prev).add(saveRes.record.id));
      } else {
        setPendingOutboxIds((prev) => {
          const next = new Set(prev);
          next.delete(saveRes.record.id);
          return next;
        });
      }
      setHasUnsavedChanges(false);
    } catch {
      activeRecordRef.current = prevRecord;
      setActiveRecord(prevRecord);
      onShowToast('Gagal menghapus foto dari dokumen SJ.', 'error');
    }
  };

  const handleSaveActiveRecord = async (markStatus?: StoreSjCheckRecord['status']) => {
    const current = activeRecordRef.current;
    if (!current) return;
    setSaving(true);
    try {
      const totals = computeStoreSjTotals(current.items);
      const updated: StoreSjCheckRecord = {
        ...current,
        ...totals,
        status: markStatus || current.status,
        updated_at: new Date().toISOString(),
      };
      const saveRes = await saveStoreSjCheckOfflineSafe(updated);
      const finalRecord = saveRes.record;
      activeRecordRef.current = finalRecord;
      setActiveRecord(finalRecord);
      setRecords((prev) => {
        const exists = prev.some((r) => r.id === finalRecord.id);
        return exists ? prev.map((r) => (r.id === finalRecord.id ? finalRecord : r)) : [finalRecord, ...prev];
      });
      setLocalDraftMap((prev) => {
        const next = { ...prev };
        delete next[finalRecord.id];
        return next;
      });
      setHasUnsavedChanges(false);
      if (saveRes.mode === 'queued_offline') {
        setPendingOutboxIds((prev) => new Set(prev).add(finalRecord.id));
        onShowToast(
          `SJ ${finalRecord.no_sj} tersimpan aman di perangkat (Mode Offline). Otomatis tersinkronisasi saat internet pulih.`,
          'warning'
        );
      } else {
        setPendingOutboxIds((prev) => {
          const next = new Set(prev);
          next.delete(finalRecord.id);
          return next;
        });
        onShowToast(`Pengecekan SJ ${finalRecord.no_sj} berhasil disimpan.`, 'success');
      }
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
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onShowToast('Live Chat membutuhkan koneksi internet. Gunakan "Salin Selisih WA" untuk menyalin laporan secara offline.', 'warning');
      return;
    }
    const me = (session?.username || '').trim().toLowerCase();
    const isSelfWarehouse = me === 'warehouse';
    const creatorLower = (rec.created_by_username || '').trim().toLowerCase();
    const targetUser = isSelfWarehouse
      ? creatorLower && creatorLower !== 'warehouse' && creatorLower !== me
        ? creatorLower
        : resolveStoreUsernameHint(rec.store_name || rec.store_code)
      : 'warehouse';
    const targetDisplay = isSelfWarehouse ? rec.store_name : 'Warehouse Pusat';

    if (!targetUser || targetUser === me) {
      onShowToast(`Akun Live Chat tujuan untuk ${targetDisplay} tidak ditemukan.`, 'error');
      return;
    }

    setSendingChatId(rec.id);
    try {
      const msg = buildStoreSjDiscrepancyMessage(rec);
      const firstPhoto = (rec.photo_urls || []).find((u) => u && !u.startsWith('data:'));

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

      const totals = computeStoreSjTotals(rec.items);
      const updated: StoreSjCheckRecord = {
        ...rec,
        ...totals,
        status: 'dilaporkan',
        shared_chat_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const saveRes = await saveStoreSjCheckOfflineSafe(updated);
      setRecords((prev) => prev.map((r) => (r.id === saveRes.record.id ? saveRes.record : r)));
      if (activeRecordRef.current?.id === saveRes.record.id) {
        activeRecordRef.current = saveRes.record;
        setActiveRecord(saveRes.record);
        setLocalDraftMap((prev) => {
          const next = { ...prev };
          delete next[saveRes.record.id];
          return next;
        });
        setHasUnsavedChanges(false);
      }
      if (saveRes.mode === 'queued_offline') {
        setPendingOutboxIds((prev) => new Set(prev).add(saveRes.record.id));
      } else {
        setPendingOutboxIds((prev) => {
          const next = new Set(prev);
          next.delete(saveRes.record.id);
          return next;
        });
      }
      onShowToast(`Laporan SJ ${rec.no_sj} terkirim ke Live Chat langsung ${targetDisplay}.`, 'success');
    } finally {
      setSendingChatId(null);
    }
  };

  const handleDelete = async (rec: StoreSjCheckRecord) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setConfirmDeleteId(null);
      onShowToast('Menghapus dokumen membutuhkan koneksi internet agar tetap sinkron dengan server.', 'warning');
      return;
    }
    try {
      await deleteStoreSjCheck(rec.id);
      await clearStoreSjLocalDraft(rec.id);
      setLocalDraftMap((prev) => {
        const next = { ...prev };
        delete next[rec.id];
        return next;
      });
      setPendingOutboxIds((prev) => {
        const next = new Set(prev);
        next.delete(rec.id);
        return next;
      });
      setRecords((prev) => prev.filter((r) => r.id !== rec.id));
      if (activeRecordRef.current?.id === rec.id) {
        activeRecordRef.current = null;
        setActiveRecord(null);
        setHasUnsavedChanges(false);
      }
      setConfirmDeleteId(null);
      onShowToast(`Pengecekan SJ ${rec.no_sj} dihapus.`, 'info');
    } catch {
      onShowToast('Gagal menghapus data pengecekan SJ.', 'error');
    }
  };

  // Derived anomaly lists & status counts for active record
  const { extraItems, overScannedItems, itemCounts } = useMemo(() => {
    const items = activeRecord?.items || [];
    const extras: StoreSjCheckItem[] = [];
    const overs: StoreSjCheckItem[] = [];
    let terscan = 0;
    let kurang = 0;
    let sesuai = 0;
    let lebihEkstra = 0;

    for (const it of items) {
      const sj = Number(it.qty_sj) || 0;
      const fisik = Number(it.qty_fisik) || 0;
      if (fisik > 0) terscan += 1;
      if (it.is_extra) {
        extras.push(it);
        lebihEkstra += 1;
      } else if (fisik > sj) {
        overs.push(it);
        lebihEkstra += 1;
      } else if (fisik < sj) {
        kurang += 1;
      } else {
        sesuai += 1;
      }
    }

    const byRecent = (a: StoreSjCheckItem, b: StoreSjCheckItem) => {
      const seqA = scanOrderBySku[a.sku.trim().toUpperCase()] || 0;
      const seqB = scanOrderBySku[b.sku.trim().toUpperCase()] || 0;
      return seqB - seqA;
    };
    extras.sort(byRecent);
    overs.sort(byRecent);

    return {
      extraItems: extras,
      overScannedItems: overs,
      itemCounts: {
        all: items.length,
        terscan,
        kurang,
        sesuai,
        lebih_ekstra: lebihEkstra,
      },
    };
  }, [activeRecord?.items, scanOrderBySku]);

  const handleSelectMetricFilter = useCallback((mode: ItemFilterMode) => {
    setItemFilterMode((prev) => (mode === 'all' ? 'all' : prev === mode ? 'all' : mode));
    requestAnimationFrame(() => {
      const el = itemsListAnchorRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top > window.innerHeight - 80 || rect.top < 0) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }, []);

  const filteredActiveItems = useMemo(() => {
    const items = activeRecord?.items || [];
    const q = deferredItemSearch.trim().toLowerCase();

    const filtered = items
      .map((it, origIdx) => ({ it, origIdx }))
      .filter(({ it }) => {
        const sj = Number(it.qty_sj) || 0;
        const fisik = Number(it.qty_fisik) || 0;
        if (itemFilterMode === 'terscan' && fisik <= 0) return false;
        if (itemFilterMode === 'kurang' && (it.is_extra || fisik >= sj)) return false;
        if (itemFilterMode === 'sesuai' && (it.is_extra || fisik !== sj)) return false;
        if (itemFilterMode === 'lebih_ekstra' && !it.is_extra && fisik <= sj) return false;

        if (q) {
          const skuMatch = it.sku.toLowerCase().includes(q);
          const nameMatch = it.nama_produk.toLowerCase().includes(q);
          if (!skuMatch && !nameMatch) return false;
        }
        return true;
      });

    if (sortByRecentScan) {
      filtered.sort((a, b) => {
        const seqA = scanOrderBySku[a.it.sku.trim().toUpperCase()] || 0;
        const seqB = scanOrderBySku[b.it.sku.trim().toUpperCase()] || 0;
        if (seqA !== seqB) return seqB - seqA;
        return a.origIdx - b.origIdx;
      });
    }

    return filtered.map((entry) => entry.it);
  }, [activeRecord?.items, itemFilterMode, deferredItemSearch, sortByRecentScan, scanOrderBySku]);

  const lastScannedSku = lastScanFeedback?.sku || '';
  const lastScanHiddenLabel = useMemo(() => {
    if (!lastScanFeedback) return null;
    const isVisible = filteredActiveItems.some((it) => it.sku === lastScanFeedback.sku);
    if (isVisible) return null;
    return itemSearchQuery.trim() ? 'pencarian saat ini' : 'filter status aktif';
  }, [lastScanFeedback, filteredActiveItems, itemSearchQuery]);

  return (
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="min-w-[200px] flex-1">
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

          <div className="flex items-center gap-1.5 min-w-0">
            {isWarehouseSide && !activeRecord && (
              <div className="w-[170px] sm:w-[210px] min-w-0">
                <ResponsiveSelect
                  options={outletSelectOptions}
                  value={selectedImportStore}
                  onChange={setSelectedImportStore}
                  defaultValue="AUTO"
                  ariaLabel="Pilih store tujuan saat impor SJ (default otomatis dari file)"
                  title="Store Tujuan Impor SJ"
                  size="sm"
                  desktopWidth={260}
                  desktopAlign="right"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={loading}
              className="h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title="Segarkan daftar SJ"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Segarkan</span>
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
              className="h-9 px-3 sm:px-3.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shrink-0"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{saving ? 'Mengimpor...' : 'Import SJ (CSV / Excel)'}</span>
              <span className="sm:hidden">{saving ? 'Proses...' : 'Import SJ'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Offline / Pending Outbox Sync Status Strip */}
      {(!isOnline || pendingOutboxIds.size > 0) && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            !isOnline
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-200'
              : 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800/80 text-indigo-900 dark:text-indigo-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {!isOnline ? (
              <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <CloudUpload className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            )}
            <span className="leading-snug">
              {!isOnline ? (
                <>
                  <strong>Mode Offline aktif</strong> — Scan, ubah qty, reset, impor CSV/Excel, dan Simpan tetap tersimpan aman di perangkat (IndexedDB). Unggah foto Drive &amp; Live Chat menunggu internet kembali.
                </>
              ) : (
                <>
                  <strong className="font-mono tabular-nums">{pendingOutboxIds.size}</strong> dokumen Cek SJ tersimpan offline dan menunggu sinkronisasi ke server.
                </>
              )}
            </span>
          </div>
          {isOnline && pendingOutboxIds.size > 0 && (
            <button
              type="button"
              onClick={() => void handleSyncOfflineQueue(false)}
              disabled={isSyncingOffline}
              className="h-8 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingOffline ? 'animate-spin' : ''}`} />
              <span>{isSyncingOffline ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
            </button>
          )}
        </div>
      )}

      {/* Active Workspace Detail */}
      {activeRecord ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="min-w-[240px] flex-1 space-y-1.5">
              {/* Line 1: Back link + transient status badges */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleBackToList}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  ← Kembali ke Daftar
                </button>
                {hasUnsavedChanges && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                    Belum disimpan
                  </span>
                )}
                {pendingOutboxIds.has(activeRecord.id) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                    <CloudUpload className="w-3 h-3" />
                    Antre Sync (Offline)
                  </span>
                )}
              </div>

              {/* Line 2: Hero No. SJ */}
              <h4 className="font-mono text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-tight break-all">
                {activeRecord.no_sj}
              </h4>

              {/* Line 3: High-contrast Asal -> Tujuan + Tanggal SJ */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
                <div className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Asal:</span>
                  <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    {activeRecord.source_name || '-'}
                  </span>
                  <span className="text-indigo-600 dark:text-indigo-400 font-black px-0.5" aria-hidden="true">→</span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tujuan:</span>
                  <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    {activeRecord.destination_name || '-'}
                  </span>
                </div>
                {shouldShowSeparateStoreLabel(
                  activeRecord.store_name,
                  activeRecord.source_name,
                  activeRecord.destination_name
                ) && (
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    Store: {activeRecord.store_name}
                  </span>
                )}
                {activeRecord.tanggal_sj && (
                  <span className="text-xs font-semibold font-mono text-slate-500 dark:text-slate-400">
                    · Tgl SJ: {activeRecord.tanggal_sj}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                disabled={saving}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Reset seluruh Qty Fisik ke 0 dan hapus semua item Ekstra"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Scan</span>
              </button>
              <button
                type="button"
                onClick={handleSetAllMatch}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 cursor-pointer whitespace-nowrap"
              >
                Sesuaikan Semua
              </button>
              <button
                type="button"
                onClick={() => void handleCopyWaSelisih(activeRecord)}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Selisih WA</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSendDirectLiveChat(activeRecord)}
                disabled={sendingChatId === activeRecord.id}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title={
                  (session?.username || '').trim().toLowerCase() === 'warehouse'
                    ? 'Kirim langsung via Direct Live Chat 1-on-1 ke akun Store terkait'
                    : 'Kirim langsung via Direct Live Chat 1-on-1 ke akun Warehouse (tanpa grup)'
                }
              >
                {sendingChatId === activeRecord.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5" />
                )}
                <span>
                  {(session?.username || '').trim().toLowerCase() === 'warehouse'
                    ? 'Chat Langsung Store'
                    : 'Chat Langsung Warehouse'}
                </span>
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

          {/* Summary Metrics Strip (Interactive Filters) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
            <button
              type="button"
              onClick={() => handleSelectMetricFilter('all')}
              aria-pressed={itemFilterMode === 'all'}
              title="Tampilkan semua produk SJ"
              className={`p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border text-left cursor-pointer transition-all hover:shadow-xs ${
                itemFilterMode === 'all'
                  ? 'border-slate-400 dark:border-slate-500 ring-2 ring-slate-300/70 dark:ring-slate-600/70'
                  : 'border-slate-200/80 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400">Total Qty SJ</span>
                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">{itemCounts.all} SKU</span>
              </div>
              <div className="text-base font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">
                {activeRecord.total_qty_sj}
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectMetricFilter('terscan')}
              aria-pressed={itemFilterMode === 'terscan'}
              title="Filter produk yang sudah dicek fisik (Qty Fisik > 0)"
              className={`p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border text-left cursor-pointer transition-all hover:shadow-xs ${
                itemFilterMode === 'terscan'
                  ? 'border-indigo-400 dark:border-indigo-500 ring-2 ring-indigo-300/70 dark:ring-indigo-700/70'
                  : 'border-slate-200/80 dark:border-slate-700/70 hover:border-indigo-300 dark:hover:border-indigo-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400">Qty Fisik Dicek</span>
                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">{itemCounts.terscan} SKU</span>
              </div>
              <div className="flex items-center justify-between gap-1 mt-0.5">
                <span className="text-base font-extrabold font-mono text-slate-900 dark:text-white">
                  {activeRecord.total_qty_fisik}
                </span>
                {itemFilterMode === 'terscan' && (
                  <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400">Filter aktif</span>
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectMetricFilter('kurang')}
              aria-pressed={itemFilterMode === 'kurang'}
              title="Filter produk selisih kurang (Qty Fisik < Qty SJ)"
              className={`p-2.5 rounded-lg bg-rose-50/60 dark:bg-rose-950/30 border text-left cursor-pointer transition-all hover:shadow-xs ${
                itemFilterMode === 'kurang'
                  ? 'border-rose-400 dark:border-rose-500 ring-2 ring-rose-300/80 dark:ring-rose-700/70'
                  : 'border-rose-200/80 dark:border-rose-800/60 hover:border-rose-300 dark:hover:border-rose-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-rose-700 dark:text-rose-300">Selisih Kurang</span>
                <span className="text-[10px] font-mono text-rose-600/80 dark:text-rose-300/80">{itemCounts.kurang} SKU</span>
              </div>
              <div className="flex items-center justify-between gap-1 mt-0.5">
                <span className="text-base font-extrabold font-mono text-rose-700 dark:text-rose-300">
                  -{activeRecord.total_kurang}
                </span>
                {itemFilterMode === 'kurang' && (
                  <span className="text-[9px] font-bold text-rose-700 dark:text-rose-300">Filter aktif</span>
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectMetricFilter('lebih_ekstra')}
              aria-pressed={itemFilterMode === 'lebih_ekstra'}
              title="Filter produk lebih dari SJ atau item ekstra"
              className={`p-2.5 rounded-lg bg-amber-50/60 dark:bg-amber-950/30 border text-left cursor-pointer transition-all hover:shadow-xs ${
                itemFilterMode === 'lebih_ekstra'
                  ? 'border-amber-400 dark:border-amber-500 ring-2 ring-amber-300/80 dark:ring-amber-700/70'
                  : 'border-amber-200/80 dark:border-amber-800/60 hover:border-amber-300 dark:hover:border-amber-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-amber-800 dark:text-amber-300">Selisih Lebih / Ekstra</span>
                <span className="text-[10px] font-mono text-amber-700/80 dark:text-amber-300/80">{itemCounts.lebih_ekstra} SKU</span>
              </div>
              <div className="flex items-center justify-between gap-1 mt-0.5">
                <span className="text-base font-extrabold font-mono text-amber-800 dark:text-amber-300">
                  +{activeRecord.total_lebih}
                </span>
                {itemFilterMode === 'lebih_ekstra' && (
                  <span className="text-[9px] font-bold text-amber-800 dark:text-amber-300">Filter aktif</span>
                )}
              </div>
            </button>
          </div>

          {/* Isolated Scan Bar + Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-start">
            <StoreSjScanBar recordId={activeRecord.id} onScan={handleScanSkuCode} />
            <input
              type="text"
              value={activeRecord.notes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder="Catatan pengecekan SJ / keterangan selisih..."
              className="w-full h-10 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {/* Last Scan Spotlight Card */}
          <LastScanSpotlightCard
            scan={lastScanFeedback}
            hiddenByFilterLabel={lastScanHiddenLabel}
            onShowAllFilter={() => {
              setItemFilterMode('all');
              setItemSearchQuery('');
            }}
            onUndoLastScan={handleUndoLastScan}
            onDismiss={() => setLastScanFeedback(null)}
          />

          {/* Panel Anomali Atas: Di Luar SJ (Ekstra) & Lebih dari SJ (Over-Scan) */}
          {(extraItems.length > 0 || overScannedItems.length > 0) && (
            <div
              className={`grid gap-2.5 ${
                extraItems.length > 0 && overScannedItems.length > 0
                  ? 'grid-cols-1 lg:grid-cols-2'
                  : 'grid-cols-1'
              }`}
            >
              {extraItems.length > 0 && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/60 dark:bg-rose-950/25 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-800 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      <span>Di Luar SJ / Ekstra ({extraItems.length} SKU)</span>
                    </div>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {extraItems.map((it) => {
                      const sz = formatDisplaySize(it.size);
                      return (
                        <div
                          key={it.sku}
                          className="bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-800/60 rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-slate-900 dark:text-white leading-snug truncate">
                              {it.nama_produk}
                              {sz !== '-' ? (
                                <span className="ml-1 text-[11px] font-semibold text-slate-500">[{sz}]</span>
                              ) : null}
                            </div>
                            <div className="font-mono text-[11px] text-rose-700 dark:text-rose-300">
                              {it.sku} · Fisik: {it.qty_fisik}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleUpdateQtyFisik(it.sku, (Number(it.qty_fisik) || 0) - 1)}
                              className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                              aria-label={`Kurangi ekstra ${it.sku}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {it.qty_fisik}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQtyFisik(it.sku, (Number(it.qty_fisik) || 0) + 1)}
                              className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                              aria-label={`Tambah ekstra ${it.sku}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveExtraItem(it.sku)}
                              className="h-7 px-2 rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ml-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {overScannedItems.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/25 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>Lebih dari SJ ({overScannedItems.length} SKU)</span>
                    </div>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {overScannedItems.map((it) => {
                      const sj = Number(it.qty_sj) || 0;
                      const fisik = Number(it.qty_fisik) || 0;
                      const diff = fisik - sj;
                      const sz = formatDisplaySize(it.size);
                      return (
                        <div
                          key={it.sku}
                          className="bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/60 rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-slate-900 dark:text-white leading-snug truncate">
                              {it.nama_produk}
                              {sz !== '-' ? (
                                <span className="ml-1 text-[11px] font-semibold text-slate-500">[{sz}]</span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                {it.sku}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 font-mono text-[10px] font-bold tabular-nums">
                                SJ: {sj} · Fisik: {fisik} (+{diff})
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleUpdateQtyFisik(it.sku, fisik - 1)}
                              className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                              aria-label={`Kurangi qty lebih ${it.sku}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {fisik}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQtyFisik(it.sku, fisik + 1)}
                              className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                              aria-label={`Tambah qty lebih ${it.sku}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateQtyFisik(it.sku, sj)}
                              className="h-7 px-2 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-mono text-[11px] font-bold cursor-pointer ml-1"
                              title={`Samakan qty fisik ke qty SJ (${sj})`}
                            >
                              = {sj}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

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

          {/* Filter Status & Pencarian Item */}
          <div ref={itemsListAnchorRef} className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
              {(
                [
                  { id: 'all', label: 'Semua', count: itemCounts.all },
                  { id: 'terscan', label: 'Sudah Dicek', count: itemCounts.terscan },
                  { id: 'kurang', label: 'Kurang', count: itemCounts.kurang },
                  { id: 'sesuai', label: 'Sesuai', count: itemCounts.sesuai },
                  { id: 'lebih_ekstra', label: 'Lebih / Ekstra', count: itemCounts.lebih_ekstra },
                ] as { id: ItemFilterMode; label: string; count: number }[]
              ).map((pill) => {
                const isActive = itemFilterMode === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setItemFilterMode(pill.id)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`font-mono text-[10px] tabular-nums px-1.5 py-0.2 rounded ${
                        isActive
                          ? 'bg-white/20 dark:bg-slate-900/15'
                          : 'bg-slate-100 dark:bg-slate-700/70 text-slate-500 dark:text-slate-300'
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setSortByRecentScan((prev) => !prev)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  sortByRecentScan
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                }`}
                title="Klik untuk beralih urutan antara Scan Terbaru di Atas dan Urutan SJ asli"
              >
                <ArrowUpDown className="w-3 h-3 shrink-0" />
                <span>{sortByRecentScan ? 'Scan Terbaru di Atas' : 'Urutan SJ'}</span>
              </button>
              <div className="relative flex-1 sm:flex-none sm:w-60 min-w-[160px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={itemSearchQuery}
                  onChange={(e) => setItemSearchQuery(e.target.value)}
                  placeholder="Cari SKU atau nama produk..."
                  className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-900 dark:text-white"
                />
                {itemSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setItemSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Hapus pencarian SKU"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Items: Exclusive viewport mount (only Mobile cards OR Desktop table in DOM) */}
          {filteredActiveItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
              Tidak ada produk yang cocok dengan filter atau pencarian saat ini.
            </div>
          ) : isDesktop ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pl-2 pr-3">SKU</th>
                    <th className="py-2 pr-3">Nama Produk</th>
                    <th className="py-2 pr-3 text-center">Size</th>
                    <th className="py-2 pr-3 text-right">Qty SJ</th>
                    <th className="py-2 pr-3 text-center">Qty Fisik</th>
                    <th className="py-2 pr-2 text-right">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredActiveItems.map((it) => {
                    const isHl = lastScannedSku === it.sku;
                    return (
                      <StoreSjDesktopRow
                        key={it.sku}
                        item={it}
                        isHighlighted={isHl}
                        lastScanSeq={isHl ? lastScanFeedback?.seq : 0}
                        lastScanTime={isHl ? lastScanFeedback?.timestamp : undefined}
                        onUpdateQty={handleUpdateQtyFisik}
                        onRemoveExtra={handleRemoveExtraItem}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {filteredActiveItems.map((it) => {
                const isHl = lastScannedSku === it.sku;
                return (
                  <StoreSjMobileCard
                    key={it.sku}
                    item={it}
                    isHighlighted={isHl}
                    lastScanSeq={isHl ? lastScanFeedback?.seq : 0}
                    lastScanTime={isHl ? lastScanFeedback?.timestamp : undefined}
                    onUpdateQty={handleUpdateQtyFisik}
                    onRemoveExtra={handleRemoveExtraItem}
                  />
                );
              })}
            </div>
          )}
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
              <div className="w-full sm:w-[200px]">
                <ResponsiveSelect
                  options={storeFilterOptions}
                  value={storeFilter}
                  onChange={setStoreFilter}
                  ariaLabel="Filter berdasarkan Store"
                  title="Filter Store"
                  size="sm"
                  defaultValue="ALL"
                  desktopWidth={240}
                  desktopAlign="right"
                />
              </div>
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
                const isQueuedOffline = pendingOutboxIds.has(rec.id);
                const hasLocalDraft = Boolean(localDraftMap[rec.id] || getStoreSjLocalDraftSync(rec.id));
                return (
                  <div
                    key={rec.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-[220px] flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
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
                        {isQueuedOffline && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                            <CloudUpload className="w-3 h-3" />
                            Antre Sync (Offline)
                          </span>
                        )}
                        {hasLocalDraft && (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                            Draft Lokal
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-x-1.5">
                        <span>{rec.source_name || '-'}</span>
                        <span className="text-indigo-600 dark:text-indigo-400 font-black" aria-hidden="true">→</span>
                        <span>{rec.destination_name || '-'}</span>
                        {shouldShowSeparateStoreLabel(rec.store_name, rec.source_name, rec.destination_name) && (
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            · Store: {rec.store_name}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        SJ {rec.total_qty_sj} / Fisik {rec.total_qty_fisik} pcs
                        {rec.tanggal_sj ? ` · Tgl SJ: ${rec.tanggal_sj}` : ''}
                        {(rec.photo_urls || []).length > 0 ? ` · ${rec.photo_urls.length} foto` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenRecord(rec)}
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
                        title={
                          (session?.username || '').trim().toLowerCase() === 'warehouse'
                            ? 'Kirim langsung via Live Chat ke akun Store terkait'
                            : 'Kirim langsung via Live Chat ke akun Warehouse'
                        }
                      >
                        {sendingChatId === rec.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <MessageSquare className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {(session?.username || '').trim().toLowerCase() === 'warehouse'
                            ? 'Chat Store'
                            : 'Chat WH'}
                        </span>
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

      {/* Modal Konfirmasi Reset Scan (Non-Blocking) */}
      {confirmResetOpen && activeRecord && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setConfirmResetOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Reset Data Scan Surat Jalan?
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Reset semua Qty Fisik SJ{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">{activeRecord.no_sj}</strong>{' '}
                  ke <strong>0</strong> dan hapus seluruh item Ekstra (di luar SJ)?
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Perubahan baru tersimpan permanen di server setelah Anda klik <strong>Simpan</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleResetAllScans}
                className="h-9 px-4 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Ya, Reset ke 0
              </button>
            </div>
          </div>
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
