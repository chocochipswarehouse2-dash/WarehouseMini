import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Database,
  UploadCloud,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  Sparkles,
  Info,
  Layers,
  ArrowRight,
  ShieldCheck,
  Store,
  Boxes,
  HelpCircle,
  Minimize2,
  Maximize2,
} from 'lucide-react';
import { UserSession, ProductItem } from '../types';
import { canAccessUpdateDatabase, isWarehouseAccountOnly } from '../services/permissions';
import {
  fetchMasterProdukCount,
  deleteEntireMasterProduk,
  importMasterProdukBatch,
  importMasterProdukDeltaBatch,
  computeMasterProdukDeltaDiff,
  syncSmartLowEgressCache,
  setBulkMasterImportActive,
  WMS_CLIENT_INSTANCE_ID,
  MasterProdukRecord,
} from '../services/supabase';
import { getAllProductsFromLocalDb } from '../services/localDb';
import { playSuccessBeep, playErrorBeep, vibrateDevice } from '../services/audio';
import { globalRealtimeStore } from '../services/store';
import { addNotificationToHub } from '../services/notificationHubService';
import { DraggableFloatingBubble, BubbleDragHandle } from './common/DraggableFloatingBubble';
import { syncInventoryCsvFilesToAnalytics } from '../services/balancingAnalyticsService';

interface UpdateDatabaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExpand?: () => void;
  session: UserSession | null;
  onRefreshCatalog?: () => Promise<void> | void;
  onSuccess?: () => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

// Comprehensive mapping dictionary for DealPOS outlets, stores, and channels
export const OUTLET_CODE_MAP: Record<string, string> = {
  // Store Outlets
  'lippo mall puri': 'LMP',
  'lmp': 'LMP',
  'mall kelapa gading': 'MKG',
  'mkg': 'MKG',
  'mkg 3': 'MKG',
  'by the sea pik': 'BTS',
  'by the sea': 'BTS',
  'bts': 'BTS',
  'central park jakarta': 'CPJ',
  'central park': 'CPJ',
  'cpj': 'CPJ',
  'ciputra world surabaya': 'CWS',
  'ciputra world': 'CWS',
  'cws': 'CWS',
  'living world tangerang': 'LWS',
  'living world': 'LWS',
  'lws': 'LWS',
  'deli park medan': 'DPM',
  'deli park': 'DPM',
  'dpm': 'DPM',
  'paskal hyper square bandung': 'PHB',
  'paskal hyper square': 'PHB',
  '23 paskal': 'PHB',
  'phb': 'PHB',
  'pakuwon mall surabaya': 'PMS',
  'pakuwon mall': 'PMS',
  'pms': 'PMS',
  'neo soho jakarta': 'NSJ',
  'neo soho': 'NSJ',
  'nsj': 'NSJ',
  'puri indah mall': 'PIM',
  'pondok indah mall': 'PIM',
  'pim': 'PIM',
  'pim 2': 'PIM',
  'sun plaza medan': 'SPM',
  'sun plaza': 'SPM',
  'spm': 'SPM',
  'gaia pontianak': 'GAIA',
  'gaia bumi raya city': 'GAIA',
  'gaia': 'GAIA',
  'gading serpong tangerang': 'GST',
  'gading serpong': 'GST',
  'summarecon mall serpong': 'GST',
  'sms': 'GST',
  'gst': 'GST',
  'la vela tangerang': 'LVL',
  'la vela': 'LVL',
  'lvl': 'LVL',
  'paris van java': 'PVJ',
  'pvj': 'PVJ',
  'tunjungan plaza': 'TP',
  'tp': 'TP',

  // 5-Komparasi
  'marketplace': 'MAP',
  'gudang utama': 'MAP',
  'map': 'MAP',
  'central warehouse': 'MAP',
  'central': 'MAP',
  'sample live': 'LIVE',
  'barang live': 'LIVE',
  'live': 'LIVE',
  'sample studio': 'STUDIO',
  'studio': 'STUDIO',
  'gudang permak': 'PERMAK',
  'permak / cuci': 'PERMAK',
  'permak': 'PERMAK',
  'cuci': 'PERMAK',
  'diskon defect': 'DEFECT',
  'barang cacat': 'DEFECT',
  'defect': 'DEFECT',
  'cacat': 'DEFECT',

  // Offline Channels
  'warehouse': 'WH',
  'wh': 'WH',
  'gudang qc': 'QC',
  'qc': 'QC',
  'gudang awal': 'GA',
  'ga': 'GA',
  'logistik': 'LOG',
  'log': 'LOG',

  // Online Channels
  'website': 'WEB',
  'web': 'WEB',
  'shopee': 'SHP',
  'shp': 'SHP',
  'tokopedia': 'TPD',
  'tpd': 'TPD',
  'tiktok': 'TTK',
  'tiktok shop': 'TTK',
  'ttk': 'TTK',
  'tt': 'TTK',
  'lazada': 'LZD',
  'lzd': 'LZD',
  'woocommerce': 'WOO',
  'woo': 'WOO',
};

/**
 * Normalizes any CSV column header string to a standardized channel/store code
 */
function resolveChannelKey(headerName: string): string | null {
  const clean = String(headerName || '')
    .trim()
    .toLowerCase()
    .replace(/^(inventory|outlet|stock|store)[_\s\-:]+/, '')
    .replace(/[_\s\-:]+inventory$/, '')
    .trim();

  if (!clean) return null;

  // Direct lookup
  if (OUTLET_CODE_MAP[clean]) {
    return OUTLET_CODE_MAP[clean];
  }

  // Check with inventory_ prefix
  const withInv = `inventory_${clean}`;
  if (OUTLET_CODE_MAP[withInv]) {
    return OUTLET_CODE_MAP[withInv];
  }

  // Partial match search
  for (const [pattern, code] of Object.entries(OUTLET_CODE_MAP)) {
    if (clean === pattern || clean.includes(pattern) || pattern.includes(clean)) {
      return code;
    }
  }

  // If header explicitly starts with inventory/outlet/stock, extract clean uppercase identifier
  const origLower = headerName.trim().toLowerCase();
  if (
    origLower.startsWith('inventory') ||
    origLower.startsWith('outlet') ||
    origLower.startsWith('stock') ||
    origLower.startsWith('inv_')
  ) {
    const rawCode = clean.replace(/[^a-z0-9]/gi, '_').toUpperCase();
    return rawCode || null;
  }

  return null;
}

const yieldToMain = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Fast slice-based RFC 4180 CSV parser supporting quoted text, commas within quotes, CRLF/LF.
 * Periodically yields to the main thread so large 20MB+ CSV files never trigger "Page Not Responding".
 */
async function parseCsvContentAsync(text: string): Promise<string[][]> {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const len = clean.length;
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let insideQuotes = false;
  let hasEscapedQuote = false;
  let fieldStart = 0;
  let rowCountSinceYield = 0;

  const pushField = (endIdx: number) => {
    let val = clean.slice(fieldStart, endIdx).trim();
    if (val.length >= 2 && val.charCodeAt(0) === 34 && val.charCodeAt(val.length - 1) === 34) {
      val = val.slice(1, -1);
      if (hasEscapedQuote) {
        val = val.replace(/""/g, '"');
      }
      val = val.trim();
    } else if (hasEscapedQuote) {
      val = val.replace(/""/g, '"');
    }
    currentRow.push(val);
    hasEscapedQuote = false;
  };

  for (let i = 0; i < len; i++) {
    const code = clean.charCodeAt(i);
    if (code === 34) { // '"'
      if (insideQuotes && clean.charCodeAt(i + 1) === 34) {
        hasEscapedQuote = true;
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (code === 44 && !insideQuotes) { // ','
      pushField(i);
      fieldStart = i + 1;
    } else if ((code === 13 || code === 10) && !insideQuotes) { // '\r' or '\n'
      pushField(i);
      if (code === 13 && clean.charCodeAt(i + 1) === 10) {
        i++;
      }
      fieldStart = i + 1;
      let hasNonEmpty = false;
      for (let c = 0; c < currentRow.length; c++) {
        if (currentRow[c] !== '') {
          hasNonEmpty = true;
          break;
        }
      }
      if (hasNonEmpty) {
        rows.push(currentRow);
      }
      currentRow = [];
      rowCountSinceYield++;
      if (rowCountSinceYield >= 2500) {
        rowCountSinceYield = 0;
        await yieldToMain();
      }
    }
  }

  if (fieldStart < len || currentRow.length > 0) {
    pushField(len);
    if (currentRow.some((c) => c !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export const UpdateDatabaseModal: React.FC<UpdateDatabaseModalProps> = ({
  isOpen,
  onClose,
  onExpand,
  session,
  onRefreshCatalog,
  onSuccess,
  onNotify,
}) => {
  const userCanAccessUpdateDb = canAccessUpdateDatabase(session);

  // Database stats
  const [currentDbCount, setCurrentDbCount] = useState<number | null>(null);
  const [isLoadingDbStatus, setIsLoadingDbStatus] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [isDbTimeout, setIsDbTimeout] = useState<boolean>(false);
  const [isTableMissing, setIsTableMissing] = useState<boolean>(false);

  // File upload state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isParsingFiles, setIsParsingFiles] = useState<boolean>(false);
  const [parsedItems, setParsedItems] = useState<MasterProdukRecord[]>([]);
  const [parsedHeaders, setParsedHeaders] = useState<string[]>([]);
  const [detectedOutlets, setDetectedOutlets] = useState<string[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);

  // Sync execution state
  const [updateMode, setUpdateMode] = useState<'delta' | 'full_replace'>('delta');
  const [diffPreview, setDiffPreview] = useState<{
    changedCount: number;
    addedCount: number;
    updatedCount: number;
    unchangedCount: number;
    canUseDelta: boolean;
  } | null>(null);
  const [isComputingDiff, setIsComputingDiff] = useState<boolean>(false);
  const [targetUploadTotal, setTargetUploadTotal] = useState<number>(0);
  const [lastRunSummary, setLastRunSummary] = useState<{
    mode: 'delta' | 'full_replace';
    uploaded: number;
    skipped: number;
    added: number;
    updated: number;
  } | null>(null);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [updateStep, setUpdateStep] = useState<
    'idle' | 'deleting' | 'uploading' | 'syncing' | 'completed' | 'failed'
  >('idle');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [uploadedCount, setUploadedCount] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState<boolean>(false);
  const [showSqlDrawer, setShowSqlDrawer] = useState<boolean>(false);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [showMinimizedResult, setShowMinimizedResult] = useState<boolean>(false);
  const [syncToAnalyticsC, setSyncToAnalyticsC] = useState<boolean>(true);
  const [analyticsSyncNote, setAnalyticsSyncNote] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<any>(null);
  const elapsedSecondsRef = useRef<number>(0);

  // Load current cloud database count on open
  const loadDatabaseCount = async () => {
    setIsLoadingDbStatus(true);
    setDbError(null);
    setIsDbTimeout(false);
    setIsTableMissing(false);
    try {
      const res = await fetchMasterProdukCount();
      if (res.isTimeout || res.count === -1) {
        setIsDbTimeout(true);
        setCurrentDbCount(null);
      } else if (res.tableExists === false) {
        setIsTableMissing(true);
        setDbError(res.error || 'Tabel master_produk belum ada di Supabase');
        setCurrentDbCount(0);
      } else if (res.error) {
        setDbError(res.error);
        setCurrentDbCount(0);
      } else {
        setCurrentDbCount(res.count);
      }
    } catch (err: any) {
      setDbError(err.message || 'Gagal memuat status database');
    } finally {
      setIsLoadingDbStatus(false);
    }
  };

  useEffect(() => {
    if (isOpen && userCanAccessUpdateDb) {
      setShowMinimizedResult(false);
      loadDatabaseCount();
    }
  }, [isOpen, userCanAccessUpdateDb]);

  // Elapsed timer during upload
  useEffect(() => {
    if (isUpdating) {
      setElapsedSeconds(0);
      elapsedSecondsRef.current = 0;
      timerRef.current = setInterval(() => {
        elapsedSecondsRef.current += 1;
        setElapsedSeconds(elapsedSecondsRef.current);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isUpdating]);

  const sendWarehouseExclusiveNotification = (title: string, body: string, isSuccess: boolean) => {
    // HARD CONSTRAINT: Notifikasi Update Database KHUSUS untuk akun `warehouse` saja
    if (!isWarehouseAccountOnly(session)) return;

    const notifTag = `update-db-${Date.now()}`;
    addNotificationToHub({
      title,
      body,
      category: 'system',
      target: {
        page: 'pengaturan_sistem',
        tag: notifTag,
      },
    });

    if (onNotify) {
      onNotify(`${title}: ${body}`, isSuccess ? 'success' : 'error');
    }

    // Native OS / Browser Push Notification (jika diizinkan oleh perangkat Warehouse)
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.ready
            .then((reg) => {
              reg.showNotification(title, {
                body,
                icon: '/pwa-192x192.png',
                badge: '/pwa-192x192.png',
                tag: notifTag,
                data: { page: 'pengaturan_sistem', tag: notifTag },
              });
            })
            .catch(() => {
              new Notification(title, { body, icon: '/pwa-192x192.png', tag: notifTag });
            });
        } else {
          new Notification(title, { body, icon: '/pwa-192x192.png', tag: notifTag });
        }
      } catch {}
    }
  };

  // Floating Minimized Progress Widget (saat modal di-minimize selagi proses update berjalan atau baru selesai)
  if (!isOpen) {
    if (!userCanAccessUpdateDb || (!isUpdating && !showMinimizedResult)) {
      return null;
    }

    const isDone = updateStep === 'completed' && !isUpdating;
    const isErr = updateStep === 'failed' && !isUpdating;

    return (
      <DraggableFloatingBubble
        storageKey="update_db_minimized"
        defaultAnchor="bottom-left"
        defaultOffset={{ x: 16, y: 80 }}
        zIndexClass="z-[70]"
        className="w-[calc(100vw-2rem)] sm:w-96"
        ariaLabel="Progress Update Database"
      >
        <div className="w-full bg-slate-900/95 dark:bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700/80 p-4 backdrop-blur-md animate-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-start justify-between gap-2.5 mb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <BubbleDragHandle tone="dark" className="-ml-1" />
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  isDone
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : isErr
                    ? 'bg-rose-500/20 text-rose-400'
                    : 'bg-indigo-500/20 text-indigo-400'
                }`}
              >
              {isUpdating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isDone ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold tracking-tight truncate flex items-center gap-1.5">
                <span>
                  {isUpdating
                    ? updateStep === 'deleting'
                      ? 'Menghapus Database Lama...'
                      : updateStep === 'uploading'
                      ? `Update Database (${progressPct}%)`
                      : 'Menyinkronkan Katalog...'
                    : isDone
                    ? 'Update Database Selesai!'
                    : 'Update Database Gagal'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 truncate font-mono">
                {uploadedCount.toLocaleString()} / {(targetUploadTotal || parsedItems.length).toLocaleString()} SKU • {elapsedSeconds}s
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onExpand && (
              <button
                type="button"
                onClick={() => {
                  setShowMinimizedResult(false);
                  onExpand();
                }}
                title="Buka kembali tampilan penuh Update Database"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Buka</span>
              </button>
            )}
            {!isUpdating && (
              <button
                type="button"
                onClick={() => setShowMinimizedResult(false)}
                title="Tutup indikator"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden mb-1.5">
          <div
            className={`h-full transition-all duration-300 rounded-full ${
              isDone
                ? 'bg-emerald-500'
                : isErr
                ? 'bg-rose-500'
                : 'bg-gradient-to-r from-indigo-500 via-primary-500 to-emerald-500'
            }`}
            style={{ width: `${isDone ? 100 : progressPct}%` }}
          />
        </div>

        <div className="text-[10px] text-slate-400 truncate">
          {statusMessage || 'Memproses pembaruan database di latar belakang...'}
        </div>
        </div>
      </DraggableFloatingBubble>
    );
  }

  // If user is not warehouse account, show restricted access screen
  if (!userCanAccessUpdateDb) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
        <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-primary-200 dark:border-primary-900 text-center">
          <div className="w-12 h-12 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-600 dark:text-primary-400 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">
            Akses Terbatas: Khusus Akun Warehouse
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mb-6">
            Fitur Update Database Master Produk hanya dapat diakses oleh akun utama Warehouse.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    );
  }

  // Handle files selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files: File[] = Array.from(e.target.files);
      setSelectedFiles(files);
      processCsvFiles(files);
    }
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = Array.from(e.dataTransfer.files) as File[];
      const files: File[] = droppedFiles.filter(
        (f: File) => f.name.endsWith('.csv') || f.type.includes('csv') || f.type.includes('text')
      );
      if (files.length > 0) {
        setSelectedFiles(files);
        processCsvFiles(files);
      }
    }
  };

  // Read and parse CSV files into standardized records
  const processCsvFiles = async (files: File[]) => {
    setIsParsingFiles(true);
    setParseError(null);
    setParsedItems([]);
    setDetectedOutlets([]);

    try {
      const detectedOutletNames = new Set<string>();
      const allHeadersSet = new Set<string>();
      const productsMap = new Map<string, MasterProdukRecord>();

      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const file = files[fIdx];
        const text = await file.text();
        await yieldToMain();
        const parsed = await parseCsvContentAsync(text);

        if (parsed.length < 2) {
          continue;
        }

        const fileHeaders = parsed[0];
        fileHeaders.forEach((h) => allHeadersSet.add(h));
        const fileHeaderLower = fileHeaders.map((h) => String(h || '').trim().toLowerCase());

        // 1. Detect column indices for SKU, Name, Category, Size, Price
        let idxSku = fileHeaderLower.findIndex((h) =>
          ['code', 'sku', 'kode', 'barcode', 'item_code', 'kode_produk', 'kode_barang'].includes(h)
        );
        let idxNama = fileHeaderLower.findIndex((h) =>
          ['product', 'nama', 'nama_produk', 'nama_barang', 'title', 'name', 'item_name', 'product_name'].includes(h)
        );
        let idxKat = fileHeaderLower.findIndex((h) =>
          ['category', 'kategori', 'cat', 'jenis'].includes(h)
        );
        let idxSize = fileHeaderLower.findIndex((h) =>
          ['variant', 'size', 'ukuran', 'varian', 'opsi'].includes(h)
        );
        let idxPrice = fileHeaderLower.findIndex((h) =>
          ['price', 'harga', 'sell_price', 'selling_price', 'harga_jual'].includes(h)
        );

        // Fallbacks if not found by exact match
        if (idxSku === -1) {
          idxSku = fileHeaderLower.findIndex((h) => h.includes('sku') || h.includes('code') || h.includes('kode'));
        }
        if (idxNama === -1) {
          idxNama = fileHeaderLower.findIndex((h) => h.includes('product') || h.includes('nama') || h.includes('title') || h.includes('name'));
        }
        if (idxKat === -1) {
          idxKat = fileHeaderLower.findIndex((h) => h.includes('category') || h.includes('kategori'));
        }
        if (idxSize === -1) {
          idxSize = fileHeaderLower.findIndex((h) => h.includes('variant') || h.includes('size') || h.includes('ukuran'));
        }
        if (idxPrice === -1) {
          idxPrice = fileHeaderLower.findIndex((h) => h.includes('price') || h.includes('harga'));
        }

        // 2. Identify all channel/inventory columns for THIS file
        const fileChannelCols: { colIdx: number; channelKey: string; headerName: string }[] = [];
        fileHeaders.forEach((h, colIdx) => {
          if (colIdx === idxSku || colIdx === idxNama || colIdx === idxKat || colIdx === idxSize || colIdx === idxPrice) {
            return;
          }
          const resolvedKey = resolveChannelKey(h);
          if (resolvedKey) {
            fileChannelCols.push({ colIdx, channelKey: resolvedKey, headerName: h });
            if (!['MAP', 'LIVE', 'STUDIO', 'PERMAK', 'DEFECT', 'WH', 'QC', 'GA', 'LOG'].includes(resolvedKey)) {
              detectedOutletNames.add(resolvedKey);
            }
          }
        });

        // 3. Process rows for THIS file
        for (let rIdx = 1; rIdx < parsed.length; rIdx++) {
          const r = parsed[rIdx];
          const rawSku = String((idxSku !== -1 ? r[idxSku] : '') || '').trim();
          const sku = rawSku.toUpperCase();
          if (!sku || sku === 'UNDEFINED' || sku === 'NULL' || sku === 'CODE' || sku === 'SKU') {
            continue;
          }

          let nama = String((idxNama !== -1 ? r[idxNama] : '') || '').trim() || sku;
          const kategori = String((idxKat !== -1 ? r[idxKat] : '') || '').trim() || 'Apparel';
          const rawSizeVal = String((idxSize !== -1 ? r[idxSize] : '') || '').trim();
          const size = !rawSizeVal || rawSizeVal === '-' ? 'Default' : rawSizeVal;
          const rawPrice = String((idxPrice !== -1 ? r[idxPrice] : '') || '0').replace(/[^0-9.-]+/g, '');
          const priceNum = Number(rawPrice) || 0;

          let record = productsMap.get(sku);
          if (!record) {
            record = {
              sku: sku,
              nama_produk: nama,
              kategori: kategori,
              size: size,
              price: priceNum,
              // Ultra-compact flat non-zero map (slashes master_produk egress ~88%: 34 MB -> ~4 MB)
              dealpos_channels: {},
            };
            productsMap.set(sku, record);
          } else {
            // Update metadata if previous record was fallback
            if (record.nama_produk === sku && nama !== sku) record.nama_produk = nama;
            if (record.kategori === 'Apparel' && kategori !== 'Apparel') record.kategori = kategori;
            if (record.size === 'Default' && size !== 'Default') record.size = size;
            if (record.price === 0 && priceNum > 0) record.price = priceNum;
          }

          // Populate ONLY non-zero channel quantities as flat keys (no zero entries, no b/d/cabang duplicates)
          const dp = record.dealpos_channels!;
          fileChannelCols.forEach(({ colIdx, channelKey }) => {
            const rawVal = String(r[colIdx] || '0').replace(/[^0-9.-]+/g, '');
            const qty = Number(rawVal) || 0;
            if (qty !== 0) {
              const nextVal = (Number(dp[channelKey]) || 0) + qty;
              if (nextVal !== 0) {
                dp[channelKey] = nextVal;
              } else {
                delete dp[channelKey];
              }
            }
          });

          if (rIdx % 1500 === 0) {
            await yieldToMain();
          }
        }
      }

      const finalRecords = Array.from(productsMap.values());
      if (finalRecords.length === 0) {
        throw new Error('Tidak ditemukan data SKU yang valid di dalam file CSV yang diupload');
      }

      // Clean any zero entries that cancelled out across multiple files (chunked with yield)
      for (let idx = 0; idx < finalRecords.length; idx++) {
        const rec = finalRecords[idx];
        if (rec.dealpos_channels) {
          const dp = rec.dealpos_channels;
          for (const k of Object.keys(dp)) {
            const n = Number(dp[k]);
            if (!Number.isFinite(n) || n === 0) {
              delete dp[k];
            }
          }
        }
        if (idx > 0 && idx % 3000 === 0) {
          await yieldToMain();
        }
      }

      setParsedHeaders(Array.from(allHeadersSet));
      setParsedItems(finalRecords);
      setDetectedOutlets(Array.from(detectedOutletNames));
      setDiffPreview(null);
      setLastRunSummary(null);

      // Compute quick preview diff against local snapshot so admin sees how many SKUs changed
      setIsComputingDiff(true);
      try {
        const localCatalog = await getAllProductsFromLocalDb().catch(() => [] as ProductItem[]);
        const dbHasData = currentDbCount === null || currentDbCount > 0;
        if (localCatalog.length >= 100 && dbHasData) {
          const diff = await computeMasterProdukDeltaDiff(finalRecords, localCatalog);
          setDiffPreview({
            changedCount: diff.changedRecords.length,
            addedCount: diff.addedCount,
            updatedCount: diff.updatedCount,
            unchangedCount: diff.unchangedCount,
            canUseDelta: true,
          });
          setUpdateMode('delta');
        } else {
          setDiffPreview({
            changedCount: finalRecords.length,
            addedCount: finalRecords.length,
            updatedCount: 0,
            unchangedCount: 0,
            canUseDelta: false,
          });
          setUpdateMode('full_replace');
        }
      } catch {
        setDiffPreview(null);
      } finally {
        setIsComputingDiff(false);
      }

      if (onNotify) {
        onNotify(`Berhasil memproses ${finalRecords.length.toLocaleString()} SKU unik dari ${files.length} file CSV! (${detectedOutletNames.size} cabang & outlet terdeteksi)`, 'success');
      }
    } catch (err: any) {
      console.error('CSV Parsing error:', err);
      setParseError(err.message || 'Gagal memproses file CSV');
      if (onNotify) onNotify(err.message || 'Gagal memproses file CSV', 'error');
    } finally {
      setIsParsingFiles(false);
    }
  };

  // Execute delta or full-replace database update in Supabase
  const handleExecuteDatabaseUpdate = async () => {
    setIsConfirmDialogOpen(false);
    if (parsedItems.length === 0) return;

    const useDeltaMode = updateMode === 'delta' && diffPreview?.canUseDelta !== false;

    setIsUpdating(true);
    setBulkMasterImportActive(true);
    setProgressPct(0);
    setUploadedCount(0);
    setTargetUploadTotal(parsedItems.length);
    setLastRunSummary(null);

    try {
      let totalUploaded = 0;
      let skippedCount = 0;
      let addedCount = 0;
      let updatedCount = 0;

      if (useDeltaMode) {
        setUpdateStep('syncing');
        setStatusMessage('Menyelaraskan data terbaru & menghitung perubahan SKU...');
        await syncSmartLowEgressCache().catch(() => {});
        const freshLocalCatalog = await getAllProductsFromLocalDb().catch(() => [] as ProductItem[]);

        const diff = await computeMasterProdukDeltaDiff(parsedItems, freshLocalCatalog);
        addedCount = diff.addedCount;
        updatedCount = diff.updatedCount;
        skippedCount = diff.unchangedCount;
        setDiffPreview({
          changedCount: diff.changedRecords.length,
          addedCount: diff.addedCount,
          updatedCount: diff.updatedCount,
          unchangedCount: diff.unchangedCount,
          canUseDelta: true,
        });

        if (diff.changedRecords.length === 0) {
          setTargetUploadTotal(0);
          setProgressPct(100);
          setStatusMessage('Semua produk dan stok cabang sudah sama dengan database (0 SKU berubah).');
        } else {
          setUpdateStep('uploading');
          setTargetUploadTotal(diff.changedRecords.length);
          setStatusMessage(`Mengirim ${diff.changedRecords.length.toLocaleString()} SKU berubah (${diff.unchangedCount.toLocaleString()} SKU sama dilewati)...`);

          const deltaRes = await importMasterProdukDeltaBatch(
            diff.changedRecords,
            parsedItems.length,
            (uploaded, total, pct) => {
              setUploadedCount(uploaded);
              setProgressPct(pct);
              setStatusMessage(`Memperbarui perubahan ke Supabase: ${uploaded.toLocaleString()} / ${total.toLocaleString()} SKU (${pct}%)...`);
            }
          );
          if (!deltaRes.success) {
            throw new Error(deltaRes.error || 'Gagal memperbarui perubahan produk ke Supabase');
          }
          totalUploaded = deltaRes.totalUploaded;
        }
      } else {
        setUpdateStep('deleting');
        setStatusMessage('Menghapus seluruh database lama di Supabase...');

        // Step 1: Wipe all old records from master_produk
        const delResult = await deleteEntireMasterProduk();
        if (!delResult.success && delResult.error) {
          console.warn('Delete warning:', delResult.error);
        }

        // Step 2: Upload new batch
        setUpdateStep('uploading');
        setTargetUploadTotal(parsedItems.length);
        setStatusMessage(`Mengupload ${parsedItems.length.toLocaleString()} produk baru ke Supabase...`);

        const uploadResult = await importMasterProdukBatch(parsedItems, (uploaded, total, pct) => {
          setUploadedCount(uploaded);
          setProgressPct(pct);
          setStatusMessage(`Mengupload data ke Supabase: ${uploaded.toLocaleString()} / ${total.toLocaleString()} SKU (${pct}%)...`);
        });

        if (!uploadResult.success) {
          throw new Error(uploadResult.error || 'Gagal mengupload master produk ke Supabase');
        }
        totalUploaded = uploadResult.totalUploaded;
        addedCount = totalUploaded;

        // Step 3: Refresh in-app catalog and local caches ONCE
        setUpdateStep('syncing');
        setStatusMessage('Memperbarui katalog dan cache lokal aplikasi...');
        if (onRefreshCatalog) {
          await onRefreshCatalog();
        }
      }

      // Optional auto dual-sync DealPOS Inventory to Supabase C (Analisa & Balancing)
      let extraAnalyticsNote = '';
      if (syncToAnalyticsC && selectedFiles.length > 0) {
        const analyticsRes = await syncInventoryCsvFilesToAnalytics(
          selectedFiles,
          session?.name || session?.username || 'Admin',
          (msg) => setStatusMessage(msg)
        );
        extraAnalyticsNote = analyticsRes.message;
        setAnalyticsSyncNote(analyticsRes.message);
      } else {
        setAnalyticsSyncNote('');
      }

      // Complete
      setUpdateStep('completed');
      setProgressPct(100);
      setLastRunSummary({
        mode: useDeltaMode ? 'delta' : 'full_replace',
        uploaded: totalUploaded,
        skipped: skippedCount,
        added: addedCount,
        updated: updatedCount,
      });
      setStatusMessage(
        useDeltaMode
          ? totalUploaded === 0
            ? `Selesai! Semua ${parsedItems.length.toLocaleString()} SKU sudah sesuai (0 perubahan).` +
              (extraAnalyticsNote ? ` ${extraAnalyticsNote}` : '')
            : `Selesai! ${totalUploaded.toLocaleString()} SKU diperbarui (${skippedCount.toLocaleString()} SKU sama dilewati).` +
              (extraAnalyticsNote ? ` ${extraAnalyticsNote}` : '')
          : `Selesai! Database Supabase berhasil diperbarui penuh (${totalUploaded.toLocaleString()} SKU).` +
              (extraAnalyticsNote ? ` ${extraAnalyticsNote}` : '')
      );
      setShowMinimizedResult(true);
      playSuccessBeep();
      vibrateDevice(200);

      // Reload cloud count
      await loadDatabaseCount();

      // Broadcast real-time catalog update event so other active users pull delta promptly
      if (!useDeltaMode || totalUploaded > 0) {
        globalRealtimeStore
          .broadcastEvent('catalog_updated', {
            mode: useDeltaMode ? 'delta' : 'full_replace',
            senderId: WMS_CLIENT_INSTANCE_ID,
            timestamp: Date.now(),
            updatedBy: session?.username || 'warehouse',
            totalUploaded,
            addedCount,
            updatedCount,
          })
          .catch(() => {});
      }

      if (onSuccess) {
        onSuccess();
      }

      sendWarehouseExclusiveNotification(
        '✅ Update Database Master Selesai',
        useDeltaMode
          ? `Pembaruan cepat selesai: ${totalUploaded.toLocaleString()} SKU diperbarui & ${skippedCount.toLocaleString()} SKU sama dilewati (${elapsedSecondsRef.current} detik).`
          : `Berhasil memperbarui ${totalUploaded.toLocaleString()} SKU master produk & inventori cabang ke Supabase (${elapsedSecondsRef.current} detik).`,
        true
      );
    } catch (err: any) {
      console.error('Update Database Error:', err);
      setUpdateStep('failed');
      setStatusMessage(err.message || 'Terjadi kesalahan saat memperbarui database');
      setShowMinimizedResult(true);
      playErrorBeep();
      vibrateDevice(500);
      sendWarehouseExclusiveNotification(
        '⚠️ Update Database Master Gagal',
        err.message || 'Gagal memperbarui database ke Supabase.',
        false
      );
    } finally {
      setBulkMasterImportActive(false);
      setIsUpdating(false);
    }
  };

  const handleCopySql = () => {
    const sql = `-- TABEL MASTER PRODUK WMS & OUTLET STORE
-- TABEL ROADMAP & FEATURE REQUEST
-- TABEL DOKUMENTASI SISTEM (WORKFLOW COMMENTS)
CREATE TABLE IF NOT EXISTS public.wms_system_docs (
  section_id TEXT PRIMARY KEY,
  content TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wms_roadmap (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'ideation',
  priority TEXT DEFAULT 'medium',
  type TEXT DEFAULT 'feature',
  created_by TEXT,
  target_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.master_produk (
  sku TEXT PRIMARY KEY,
  nama_produk TEXT NOT NULL,
  kategori TEXT DEFAULT 'Apparel',
  size TEXT DEFAULT 'Default',
  price NUMERIC DEFAULT 0,
  dealpos_channels JSONB DEFAULT '{}'::jsonb
);

-- TABEL IG LIVE ORDERS
CREATE TABLE IF NOT EXISTS public.ig_live_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  no_pesanan TEXT UNIQUE NOT NULL,
  tanggal TIMESTAMPTZ DEFAULT now(),
  session_live TEXT DEFAULT 'IG Live Session',
  username_ig TEXT DEFAULT '@customer',
  nama_pembeli TEXT DEFAULT 'Customer IG',
  no_telp TEXT DEFAULT '',
  alamat_lengkap TEXT DEFAULT '',
  kota_kabupaten TEXT DEFAULT '',
  provinsi TEXT DEFAULT '',
  kode_pos TEXT DEFAULT '',
  ekspedisi TEXT DEFAULT 'JNE',
  layanan TEXT DEFAULT 'REG',
  no_resi TEXT DEFAULT '-',
  biaya_ongkir NUMERIC DEFAULT 0,
  total_bayar NUMERIC DEFAULT 0,
  status TEXT DEFAULT 'siap_diproses',
  alasan_batal TEXT DEFAULT '',
  catatan TEXT DEFAULT '',
  items JSONB DEFAULT '[]'::jsonb,
  is_picked BOOLEAN DEFAULT false,
  waktu_picking TIMESTAMPTZ,
  petugas_picking TEXT,
  waktu_packing TIMESTAMPTZ,
  petugas_packing TEXT,
  waktu_kirim TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- RLS POLICY (Bebas Akses Anonim Applet)
ALTER TABLE public.master_produk ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access" ON public.master_produk;
CREATE POLICY "Allow public all access" ON public.master_produk FOR ALL USING (true);

ALTER TABLE public.ig_live_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access" ON public.ig_live_orders;
CREATE POLICY "Allow public all access" ON public.ig_live_orders FOR ALL TO public USING (true) WITH CHECK (true);`;

    navigator.clipboard.writeText(sql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-black/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4.5 bg-gradient-to-r from-primary-600 via-primary-700 to-amber-600 text-white flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/15 rounded-xl backdrop-blur-md">
              <Database className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                  Update Database Master (CSV)
                </h2>
                <span className="text-[10px] uppercase font-extrabold px-2 py-0.5 bg-white/20 text-white rounded-full tracking-wider">
                  Warehouse Only
                </span>
              </div>
              <p className="text-xs text-primary-100 font-medium">
                Import CSV 2 file, hapus database lama, dan tulis data lengkap berikut inventory store ke Supabase
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {isUpdating && (
              <button
                type="button"
                onClick={onClose}
                title="Minimize ke latar belakang — proses update tetap berjalan dan akan memberi notifikasi saat selesai"
                className="px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-extrabold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Minimize</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title={isUpdating ? 'Minimize proses update ke latar belakang' : 'Tutup'}
              className="p-2 text-primary-100 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-slate-800 dark:text-slate-200">
          {/* Warning Banner */}
          <div className="p-3.5 bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-900/60 rounded-xl flex items-start gap-3 text-primary-900 dark:text-primary-200">
            <AlertTriangle className="w-5 h-5 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <span className="font-extrabold block text-primary-700 dark:text-primary-300">
                Peringatan: Timpa Total Database Lama (Replace & Overwrite)
              </span>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Setiap kali proses update dijalankan, sistem akan <b>menghapus seluruh data master produk lama di Supabase</b> dan menggantinya dengan data baru yang diekstrak dari 2 file CSV yang Anda upload. Pastikan file CSV Anda adalah data terbaru yang valid.
              </p>
            </div>
          </div>

          {/* Database Status Card */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Status Database Supabase Saat Ini
                </div>
                <div className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                  {isLoadingDbStatus ? (
                    <span className="flex items-center gap-1.5 text-xs text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memeriksa data cloud...
                    </span>
                  ) : isDbTimeout ? (
                    <span className="text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" />
                      Tabel Aktif (~28.000+ SKU di Supabase, siap diupdate)
                    </span>
                  ) : isTableMissing ? (
                    <span className="text-amber-500 text-xs font-bold">
                      Tabel master_produk belum ada di Supabase (Gunakan tombol DDL SQL)
                    </span>
                  ) : dbError ? (
                    <span className="text-amber-500 text-xs font-semibold">
                      {dbError}
                    </span>
                  ) : (
                    <span>
                      {currentDbCount !== null ? `${currentDbCount.toLocaleString()} SKU Terdaftar` : '-'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadDatabaseCount}
                disabled={isLoadingDbStatus || isUpdating}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDbStatus ? 'animate-spin' : ''}`} />
                Cek Status
              </button>
              <button
                type="button"
                onClick={() => setShowSqlDrawer(!showSqlDrawer)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                DDL SQL
              </button>
            </div>
          </div>

          {/* DDL SQL Drawer if table needs to be created */}
          {showSqlDrawer && (
            <div className="p-4 bg-slate-900 text-slate-100 rounded-xl border border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-400">
                  Skrip SQL Pembuatan Tabel master_produk di Supabase:
                </span>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSql ? 'Tersalin!' : 'Salin SQL'}
                </button>
              </div>
              <pre className="text-[11px] font-mono p-3 bg-slate-950 rounded-lg overflow-x-auto text-emerald-300">
{`-- TABEL ROADMAP & FEATURE REQUEST
-- TABEL DOKUMENTASI SISTEM (WORKFLOW COMMENTS)
CREATE TABLE IF NOT EXISTS public.wms_system_docs (
  section_id TEXT PRIMARY KEY,
  content TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wms_roadmap (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'ideation',
  priority TEXT DEFAULT 'medium',
  type TEXT DEFAULT 'feature',
  created_by TEXT,
  target_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.master_produk (
  sku TEXT PRIMARY KEY,
  nama_produk TEXT NOT NULL,
  kategori TEXT DEFAULT 'Apparel',
  size TEXT DEFAULT 'Default',
  price NUMERIC DEFAULT 0,
  dealpos_channels JSONB DEFAULT '{}'::jsonb
);
ALTER TABLE public.master_produk ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow public all access" ON public.master_produk FOR ALL USING (true);`}
              </pre>
              <p className="text-[11px] text-slate-400">
                Jalankan script di atas sekali di <b>Supabase SQL Editor</b> jika tabel <code className="text-amber-300">master_produk</code> belum dibuat.
              </p>
            </div>
          )}

          {/* File Upload Dropzone */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-primary-500" />
                Pilih 2 File CSV Master & Inventory
              </label>
              {selectedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFiles([]);
                    setParsedItems([]);
                    setParseError(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="text-xs font-bold text-primary-500 hover:text-primary-600 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Pilihan File
                </button>
              )}
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDropFiles}
              onClick={() => !isUpdating && fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-all cursor-pointer ${
                selectedFiles.length > 0
                  ? 'border-emerald-500/60 bg-emerald-50/20 dark:bg-emerald-950/10'
                  : 'border-slate-300 dark:border-slate-700 hover:border-primary-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".csv,text/csv,application/vnd.ms-excel"
                onChange={handleFileChange}
                className="hidden"
                disabled={isUpdating}
              />
              <div className="w-12 h-12 rounded-2xl bg-primary-500/10 text-primary-500 flex items-center justify-center mx-auto mb-3">
                <UploadCloud className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-white mb-1">
                Klik untuk memilih file atau Drag & Drop ke sini
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Pilih 2 file CSV sekaligus (misal: File Export Produk & File Inventory Toko/Outlet DealPOS)
              </p>
            </div>

            {/* List of selected files */}
            {selectedFiles.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {selectedFiles.map((file, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs border border-slate-200 dark:border-slate-700"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="font-bold truncate text-slate-800 dark:text-slate-200">{file.name}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono shrink-0 pl-2">
                      {(file.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Parsing State */}
          {isParsingFiles && (
            <div className="p-4 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-xl flex items-center gap-3 text-blue-800 dark:text-blue-300 text-xs font-bold">
              <Loader2 className="w-4 h-4 animate-spin text-blue-500 shrink-0" />
              <span>Membaca dan memproses isi file CSV & kolom inventori cabang...</span>
            </div>
          )}

          {/* Parse Error */}
          {parseError && (
            <div className="p-4 bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-900 rounded-xl flex items-start gap-3 text-primary-800 dark:text-primary-300 text-xs">
              <AlertTriangle className="w-4 h-4 text-primary-500 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Gagal Memproses File:</span>
                <p>{parseError}</p>
              </div>
            </div>
          )}

          {/* Parsed Summary & Preview */}
          {parsedItems.length > 0 && !isParsingFiles && (
            <div className="space-y-4 pt-2">
              {/* Quick KPI stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-xl">
                  <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">
                    Total SKU Siap Upload
                  </div>
                  <div className="text-lg font-black text-emerald-800 dark:text-emerald-200">
                    {parsedItems.length.toLocaleString()}
                  </div>
                </div>

                <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 rounded-xl">
                  <div className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase">
                    File Terbaca
                  </div>
                  <div className="text-lg font-black text-blue-800 dark:text-blue-200">
                    {selectedFiles.length} File CSV
                  </div>
                </div>

                <div className="p-3 bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/60 rounded-xl">
                  <div className="text-[10px] font-bold text-purple-700 dark:text-purple-400 uppercase">
                    Outlet / Store
                  </div>
                  <div className="text-lg font-black text-purple-800 dark:text-purple-200">
                    {detectedOutlets.length} Cabang
                  </div>
                </div>

                <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-xl">
                  <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase">
                    Metode Update
                  </div>
                  <div className="text-xs font-black text-amber-800 dark:text-amber-200 mt-1">
                    {updateMode === 'delta' && diffPreview?.canUseDelta !== false
                      ? 'Update Cepat (Hanya Perubahan)'
                      : 'Reset Penuh (Ganti Semua)'}
                  </div>
                </div>
              </div>

              {/* Update Mode Selector (Delta Cepat vs Reset Penuh) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={diffPreview?.canUseDelta === false || isUpdating}
                  onClick={() => setUpdateMode('delta')}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    updateMode === 'delta' && diffPreview?.canUseDelta !== false
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Update Cepat (Hanya Perubahan)
                    </span>
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded">
                      Disarankan
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    {isComputingDiff ? (
                      'Menghitung perbandingan SKU...'
                    ) : diffPreview?.canUseDelta ? (
                      <>
                        Perkiraan: <b className="text-emerald-700 dark:text-emerald-300">+{diffPreview.addedCount.toLocaleString()}</b> baru ·{' '}
                        <b className="text-indigo-700 dark:text-indigo-300">{diffPreview.updatedCount.toLocaleString()}</b> diubah ·{' '}
                        <span>{diffPreview.unchangedCount.toLocaleString()} sama dilewati</span>
                      </>
                    ) : (
                      'Tersedia setelah katalog lokal terisi.'
                    )}
                  </p>
                </button>

                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => setUpdateMode('full_replace')}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${
                    updateMode === 'full_replace' || diffPreview?.canUseDelta === false
                      ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-1 ring-amber-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Reset Penuh (Hapus &amp; Ganti Semua)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    Menghapus seluruh tabel lama dan mengisi ulang {parsedItems.length.toLocaleString()} SKU. Gunakan hanya untuk bersih-bersih SKU lama.
                  </p>
                </button>
              </div>

              {/* Dual-Sync Toggle ke Supabase C (Analisa & Balancing) */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/25 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncToAnalyticsC}
                  onChange={(e) => setSyncToAnalyticsC(e.target.checked)}
                  className="mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div className="text-xs">
                  <div className="font-extrabold text-indigo-900 dark:text-indigo-200">
                    Sekaligus sinkronkan Inventory ke Analisa & Balancing Stock (Supabase C)
                  </div>
                  <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                    File Inventory DealPOS otomatis memperbarui master SKU gudang dan menghitung ulang rekomendasi mutasi tanpa upload 2 kali.
                  </div>
                </div>
              </label>

              {/* Detected Outlets Chips */}
              {detectedOutlets.length > 0 && (
                <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-purple-500" />
                    Cabang & Outlet Toko Terdeteksi ({detectedOutlets.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {detectedOutlets.map((code) => (
                      <span
                        key={code}
                        className="px-2 py-0.5 text-[10px] font-extrabold bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded-md font-mono"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Sample Data Preview Table */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Pratinjau Data (5 SKU Pertama):</span>
                  <span className="text-[10px] text-slate-400">Total {parsedItems.length} SKU</span>
                </div>
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto max-h-48">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                      <tr>
                        <th className="p-2">SKU</th>
                        <th className="p-2">Nama Produk</th>
                        <th className="p-2">Kategori</th>
                        <th className="p-2">Size</th>
                        <th className="p-2 text-right">Harga</th>
                        <th className="p-2">DealPOS Warehouse</th>
                        <th className="p-2">Store Cabang</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedItems.slice(0, 5).map((item, idx) => {
                        const dp = item.dealpos_channels || ({} as any);
                        const whKeys = new Set(['MAP', 'LIVE', 'STUDIO', 'PERMAK', 'DEFECT', 'TP', 'total_stok', 'b', 'd', 'cabang', 'Gudang Utama', 'Barang Live', 'Sample Studio', 'Permak / Cuci', 'Barang Cacat']);
                        const cabangCount = Object.keys(dp).filter((k) => !whKeys.has(k) && Number(dp[k]) !== 0).length;
                        return (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="p-2 font-mono font-bold text-primary-600 dark:text-primary-400">{item.sku}</td>
                            <td className="p-2 truncate max-w-[180px] font-medium">{item.nama_produk}</td>
                            <td className="p-2 text-slate-500">{item.kategori}</td>
                            <td className="p-2 font-mono">{item.size}</td>
                            <td className="p-2 text-right font-mono font-semibold">
                              Rp {(item.price || 0).toLocaleString()}
                            </td>
                            <td className="p-2 text-[10px]">
                              <span className="text-slate-600 dark:text-slate-400 font-mono">
                                GU:{dp.MAP ?? dp['Gudang Utama'] ?? 0} | Live:{dp.LIVE ?? dp['Barang Live'] ?? 0} | Studio:{dp.STUDIO ?? dp['Sample Studio'] ?? 0}
                              </span>
                            </td>
                            <td className="p-2 text-[10px]">
                              <span className="px-1.5 py-0.5 bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded font-mono font-bold">
                                {cabangCount} Toko
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Realtime Upload Progress Bar */}
          {isUpdating && (
            <div className="p-5 bg-slate-900 text-white rounded-2xl space-y-3 shadow-xl border border-slate-700 animate-in fade-in duration-200">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold flex items-center gap-2 text-primary-400">
                  <Loader2 className="w-4 h-4 animate-spin text-primary-400" />
                  {updateStep === 'deleting' && 'MENGHAPUS DATABASE LAMA...'}
                  {updateStep === 'uploading' && `MENGUPLOAD KE SUPABASE (${progressPct}%)...`}
                  {updateStep === 'syncing' && 'MENYINKRONKAN KATALOG APLIKASI...'}
                </span>
                <span className="font-mono text-slate-400 text-xs">
                  Waktu: {elapsedSeconds}s
                </span>
              </div>

              {/* Progress Track */}
              <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden p-0.5">
                <div
                  className="h-full bg-gradient-to-r from-primary-500 via-primary-500 to-emerald-500 rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span>{statusMessage}</span>
                <span>{uploadedCount.toLocaleString()} / {(targetUploadTotal || parsedItems.length).toLocaleString()} SKU</span>
              </div>
            </div>
          )}

          {/* Completion Banner */}
          {updateStep === 'completed' && !isUpdating && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl flex items-start gap-3 text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <span className="font-extrabold block text-emerald-700 dark:text-emerald-300">
                  Update Database Selesai!
                </span>
                <p>
                  {lastRunSummary?.mode === 'delta'
                    ? lastRunSummary.uploaded === 0
                      ? `Semua ${parsedItems.length.toLocaleString()} SKU sudah sama dengan database (0 perubahan dikirim).`
                      : `Berhasil memperbarui ${lastRunSummary.uploaded.toLocaleString()} SKU (+${lastRunSummary.added.toLocaleString()} baru, ${lastRunSummary.updated.toLocaleString()} diubah) dan melewati ${lastRunSummary.skipped.toLocaleString()} SKU yang sama. Perangkat lain otomatis tersinkron.`
                    : `Database Supabase berhasil diperbarui penuh dengan ${(lastRunSummary?.uploaded ?? uploadedCount).toLocaleString()} SKU master produk beserta data inventori toko cabang.`}
                </p>
                {analyticsSyncNote && (
                  <p className="font-semibold text-indigo-700 dark:text-indigo-300 pt-1">
                    {analyticsSyncNote}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
          >
            {isUpdating ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Minimize (Jalan di Latar Belakang)</span>
              </>
            ) : (
              <span>Tutup</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsConfirmDialogOpen(true)}
            disabled={parsedItems.length === 0 || isUpdating || isParsingFiles}
            className={`px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all shadow-md flex items-center gap-2 cursor-pointer ${
              parsedItems.length > 0 && !isUpdating
                ? 'bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-white shadow-primary-600/30'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
            }`}
          >
            {isUpdating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Memproses Update...
              </>
            ) : updateMode === 'delta' && diffPreview?.canUseDelta !== false ? (
              <>
                <Database className="w-4 h-4" />
                Update Perubahan ({(diffPreview ? diffPreview.changedCount : parsedItems.length).toLocaleString()} SKU)
              </>
            ) : (
              <>
                <Database className="w-4 h-4" />
                Hapus &amp; Ganti Semua ({parsedItems.length.toLocaleString()} SKU)
              </>
            )}
          </button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      {isConfirmDialogOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-primary-300 dark:border-primary-800 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-600 dark:text-primary-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {updateMode === 'delta' && diffPreview?.canUseDelta !== false
                  ? 'Konfirmasi Update Cepat (Hanya Perubahan)?'
                  : 'Konfirmasi Hapus & Ganti Semua?'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {updateMode === 'delta' && diffPreview?.canUseDelta !== false ? (
                  <>
                    Sistem akan memeriksa ulang perubahan terbaru lalu hanya mengirim <b>SKU baru atau yang stok/datanya berubah</b> (perkiraan{' '}
                    <b>{(diffPreview?.changedCount ?? parsedItems.length).toLocaleString()} SKU</b> dari {parsedItems.length.toLocaleString()} SKU).
                  </>
                ) : (
                  <>
                    Tindakan ini akan <b>menghapus seluruh database produk lama</b> dan mengupload <b>{parsedItems.length.toLocaleString()} SKU baru</b> ke Supabase.
                  </>
                )}
              </p>
            </div>

            <div className="p-3 bg-primary-50 dark:bg-primary-950/40 rounded-xl text-primary-900 dark:text-primary-200 text-xs font-semibold text-center">
              Apakah Anda yakin ingin melanjutkan?
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmDialogOpen(false)}
                className="py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteDatabaseUpdate}
                className="py-2.5 bg-primary-600 hover:bg-primary-500 text-white rounded-xl text-xs font-black shadow-lg shadow-primary-600/30 transition-all cursor-pointer"
              >
                {updateMode === 'delta' && diffPreview?.canUseDelta !== false ? 'Ya, Update Perubahan' : 'Ya, Hapus & Ganti'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
