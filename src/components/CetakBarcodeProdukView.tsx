import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PageInfoButton } from './common/PageInfoButton';
import * as XLSX from 'xlsx';
import {
  Check,
  Eye,
  FileSpreadsheet,
  ListChecks,
  Minus,
  Plus,
  Printer,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { ProductItem, UserSession } from '../types';
import {
  formatLabelPriceDisplay,
  formatRetailProductName,
  sanitizeLabelVariant,
} from '../utils/csvToolsUtils';
import { extractSizeFromSku, rankProductPartialMatches } from '../utils/sortUtils';
import {
  DEFAULT_THERMAL_BARCODE_CONFIG,
  THERMAL_CONFIG_UPDATED_EVENT,
  ThermalBarcodeConfig,
  ThermalPrintItem,
  executeDirectInPageThermalPrint,
  loadThermalBarcodeConfig,
  saveThermalBarcodeConfig,
} from '../utils/thermalBarcodeEngine';
import { SingleThermalLabel } from './tools/SingleThermalLabel';
import { ThermalLabelSettingsPanel } from './tools/ThermalLabelSettingsPanel';

interface BarcodeQueueItem {
  id: string;
  name: string;
  size: string;
  sku: string;
  price: string;
  qty: number;
}

interface CatalogVariantEntry {
  sku: string;
  name: string;
  variant: string;
  category: string;
  price: string;
}

interface CatalogProductGroup {
  productName: string;
  category: string;
  variants: CatalogVariantEntry[];
}

const QUEUE_STORAGE_KEY = 'CHO_BARCODE_QUEUE_SESSION';

interface CetakBarcodeProdukViewProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  embedded?: boolean;
}

function resolveCatalogItemPrice(p: ProductItem): number {
  const direct = Number(p.price) || 0;
  if (direct > 0) return direct;
  const ch = (p as any).dealpos_channels;
  if (ch && typeof ch === 'object') {
    const tp = Number(ch.TP || ch.tp || 0);
    if (tp > 0) return tp;
  }
  return 0;
}

export const CetakBarcodeProdukView: React.FC<CetakBarcodeProdukViewProps> = ({
  productCatalog = [],
  onShowToast,
  embedded = false,
}) => {
  const [config, setConfig] = useState<ThermalBarcodeConfig>(() => loadThermalBarcodeConfig());

  const handleSetConfig = (next: ThermalBarcodeConfig) => {
    const clean = saveThermalBarcodeConfig(next, true);
    setConfig(clean);
  };

  useEffect(() => {
    const syncListener = (e: Event) => {
      const detail = (e as CustomEvent<ThermalBarcodeConfig>)?.detail;
      if (detail) {
        setConfig(detail);
      } else {
        setConfig(loadThermalBarcodeConfig());
      }
    };
    window.addEventListener(THERMAL_CONFIG_UPDATED_EVENT, syncListener);
    return () => window.removeEventListener(THERMAL_CONFIG_UPDATED_EVENT, syncListener);
  }, []);

  const [queue, setQueue] = useState<BarcodeQueueItem[]>(() => {
    try {
      const saved = localStorage.getItem(QUEUE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (it) => it && it.sku !== 'SWY-TOP-01-S' && it.sku !== 'CLR-DRS-08-AS'
          );
        }
      }
    } catch {
      // ignore corrupted queue
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
    } catch {
      // ignore quota error
    }
  }, [queue]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategoryFilter, setSearchCategoryFilter] = useState('ALL');
  const [manualForm, setManualForm] = useState({ name: '', size: '', sku: '', price: '', qty: '1' });
  const [showManualForm, setShowManualForm] = useState(false);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRawRows, setImportRawRows] = useState<any[][]>([]);
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [columnMap, setColumnMap] = useState({ name: '', size: '', sku: '', price: '', qty: '' });
  const [importFileName, setImportFileName] = useState('');

  const [previewZoom, setPreviewZoom] = useState<number>(1.5);
  const [activeTab, setActiveTab] = useState<'queue' | 'settings'>('queue');
  const [isPrinting, setIsPrinting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const notify = (msg: string, type: 'success' | 'error' | 'info' | 'warning' = 'success') => {
    onShowToast?.(msg, type);
  };

  const catalogBySkuMap = useMemo(() => {
    const map = new Map<string, CatalogVariantEntry>();
    for (const p of productCatalog) {
      const sku = String((p as any).sku || p.k || '').trim();
      if (!sku) continue;
      const rawName = String(p.p || p.n || sku).trim();
      const rawSize = String(p.s || extractSizeFromSku(sku) || '').trim();
      const priceVal = resolveCatalogItemPrice(p);
      map.set(sku.toUpperCase(), {
        sku,
        name: formatRetailProductName(rawName),
        variant: sanitizeLabelVariant(rawSize) || rawSize || '-',
        category: String(p.category || p.c || 'Pakaian').trim(),
        price: priceVal > 0 ? String(priceVal) : '0',
      });
    }
    return map;
  }, [productCatalog]);

  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    catalogBySkuMap.forEach((entry) => {
      if (entry.category) set.add(entry.category);
    });
    return Array.from(set).sort();
  }, [catalogBySkuMap]);

  const searchResults = useMemo<CatalogProductGroup[]>(() => {
    const q = searchQuery.trim();
    if (!q) return [];

    const categoryLower = searchCategoryFilter.toLowerCase();
    const pool: CatalogVariantEntry[] = [];
    for (const entry of catalogBySkuMap.values()) {
      if (
        searchCategoryFilter !== 'ALL' &&
        entry.category.toLowerCase() !== categoryLower
      ) {
        continue;
      }
      pool.push(entry);
    }

    const matched = rankProductPartialMatches(
      q,
      pool,
      (entry) => ({
        sku: entry.sku,
        name: entry.name,
        size: entry.variant,
        category: entry.category,
      }),
      160
    );

    const groupsMap = new Map<string, CatalogProductGroup>();
    matched.forEach((item) => {
      const key = item.name || 'Produk';
      let grp = groupsMap.get(key);
      if (!grp) {
        grp = {
          productName: key,
          category: item.category,
          variants: [],
        };
        groupsMap.set(key, grp);
      }
      grp.variants.push(item);
    });

    return Array.from(groupsMap.values());
  }, [searchQuery, searchCategoryFilter, catalogBySkuMap]);

  const getQueueQtyForSku = (sku: string) => {
    const found = queue.find((it) => it.sku.toUpperCase() === sku.toUpperCase());
    return found ? found.qty : 0;
  };

  const handleAddVariantToQueue = (v: CatalogVariantEntry) => {
    setQueue((prev) => {
      const existingIdx = prev.findIndex((it) => it.sku.toUpperCase() === v.sku.toUpperCase());
      if (existingIdx !== -1) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          qty: (Number(next[existingIdx].qty) || 1) + 1,
        };
        return next;
      }
      const cleanSize = sanitizeLabelVariant(v.variant);
      return [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: v.name,
          size: cleanSize,
          sku: v.sku,
          price: v.price || '0',
          qty: 1,
        },
        ...prev,
      ];
    });
    notify(`+1 ${v.name} (${v.sku}) ditambahkan ke antrean.`, 'success');
  };

  const handleAddAllVariants = (group: CatalogProductGroup) => {
    setQueue((prev) => {
      const next = [...prev];
      group.variants.forEach((v) => {
        const idx = next.findIndex((it) => it.sku.toUpperCase() === v.sku.toUpperCase());
        if (idx !== -1) {
          next[idx] = { ...next[idx], qty: (Number(next[idx].qty) || 1) + 1 };
        } else {
          next.unshift({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: v.name,
            size: sanitizeLabelVariant(v.variant),
            sku: v.sku,
            price: v.price || '0',
            qty: 1,
          });
        }
      });
      return next;
    });
    notify(`Semua varian (${group.variants.length}) ${group.productName} ditambahkan.`, 'success');
  };

  const expandedPrintList = useMemo<ThermalPrintItem[]>(() => {
    const list: ThermalPrintItem[] = [];
    queue.forEach((item) => {
      const count = Math.max(1, Math.floor(Number(item.qty) || 1));
      for (let i = 0; i < count; i++) {
        list.push({
          sku: item.sku,
          name: item.name,
          size: item.size,
          price: item.price,
        });
      }
    });
    return list;
  }, [queue]);

  const printPages = useMemo<Array<Array<ThermalPrintItem | null>>>(() => {
    if (config.lineMode === '1') {
      return expandedPrintList.map((item) => [item]);
    }
    const pairs: Array<Array<ThermalPrintItem | null>> = [];
    for (let i = 0; i < expandedPrintList.length; i += 2) {
      pairs.push([expandedPrintList[i], expandedPrintList[i + 1] || null]);
    }
    return pairs;
  }, [expandedPrintList, config.lineMode]);

  const handleTriggerPrint = async () => {
    if (expandedPrintList.length === 0) {
      notify('Antrean cetak masih kosong. Cari produk atau input manual terlebih dahulu.', 'warning');
      return;
    }
    setIsPrinting(true);
    try {
      await executeDirectInPageThermalPrint(printPages, config);
      notify(`Menyiapkan cetak ${expandedPrintList.length} stiker...`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal menyiapkan cetakan label thermal.', 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm.sku.trim() && !manualForm.name.trim()) {
      notify('Isi minimal Nama Produk atau Kode SKU.', 'error');
      return;
    }
    const cleanSku = manualForm.sku.trim() || `SKU-${Date.now().toString().slice(-6)}`;
    const masterHit = catalogBySkuMap.get(cleanSku.toUpperCase());
    const newItem: BarcodeQueueItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: formatRetailProductName(manualForm.name.trim() || masterHit?.name || 'Produk Baru'),
      size: sanitizeLabelVariant(manualForm.size.trim() || masterHit?.variant || ''),
      sku: cleanSku,
      price: manualForm.price.trim() || masterHit?.price || '0',
      qty: Math.max(1, parseInt(manualForm.qty, 10) || 1),
    };
    setQueue((prev) => [newItem, ...prev]);
    setManualForm({ name: '', size: '', sku: '', price: '', qty: '1' });
    setShowManualForm(false);
    notify('Produk ditambahkan ke antrean cetak.', 'success');
  };

  const handleFileSelect = (file?: File) => {
    if (!file) return;
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const buffer = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonRows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });

        if (jsonRows.length < 2) {
          notify('File tidak memiliki baris data.', 'error');
          return;
        }

        const headers = (jsonRows[0] || []).map((h) => String(h || '').trim());
        const rows = jsonRows.slice(1).filter((r) => Array.isArray(r) && r.some((cell) => String(cell || '').trim() !== ''));

        setImportHeaders(headers);
        setImportRawRows(rows);

        const map = { name: '', size: '', sku: '', price: '', qty: '' };
        headers.forEach((h) => {
          const lower = h.toLowerCase();
          if (!map.name && (lower.includes('nama') || lower.includes('name') || lower.includes('product') || lower.includes('item'))) {
            map.name = h;
          } else if (!map.sku && (lower.includes('sku') || lower.includes('barcode') || lower.includes('code') || lower.includes('kode'))) {
            map.sku = h;
          } else if (!map.size && (lower.includes('size') || lower.includes('ukuran') || lower.includes('varian') || lower.includes('variant'))) {
            map.size = h;
          } else if (!map.price && (lower.includes('price') || lower.includes('harga') || lower.includes('retail') || lower.includes('jual'))) {
            map.price = h;
          } else if (!map.qty && (lower.includes('qty') || lower.includes('stok') || lower.includes('jumlah') || lower.includes('stock'))) {
            map.qty = h;
          }
        });

        if (!map.name && headers[0]) map.name = headers[0];
        if (!map.sku && headers[1]) map.sku = headers[1];

        setColumnMap(map);
        setImportModalOpen(true);
        notify(`Membaca ${rows.length} baris dari ${file.name}.`, 'info');
      } catch (err: any) {
        notify(`Gagal memproses file: ${err?.message || 'Format tidak didukung'}`, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleConfirmImport = () => {
    if (!columnMap.sku && !columnMap.name) {
      notify('Pilih minimal kolom Nama Produk atau SKU.', 'error');
      return;
    }

    const nameIdx = importHeaders.indexOf(columnMap.name);
    const sizeIdx = importHeaders.indexOf(columnMap.size);
    const skuIdx = importHeaders.indexOf(columnMap.sku);
    const priceIdx = importHeaders.indexOf(columnMap.price);
    const qtyIdx = importHeaders.indexOf(columnMap.qty);

    const newItems: BarcodeQueueItem[] = importRawRows.map((row, idx) => {
      const rawSku = skuIdx !== -1 ? String(row[skuIdx] || '').trim() : '';
      const cleanSku = rawSku || `SKU-${idx + 1}`;
      const master = catalogBySkuMap.get(cleanSku.toUpperCase());

      const rawName = nameIdx !== -1 ? String(row[nameIdx] || '').trim() : '';
      const rawSize = sizeIdx !== -1 ? String(row[sizeIdx] || '').trim() : '';
      const rawPrice = priceIdx !== -1 ? String(row[priceIdx] || '').replace(/[^0-9]/g, '') : '';
      const parsedQty = qtyIdx !== -1 ? parseInt(String(row[qtyIdx] || '1'), 10) || 1 : 1;

      const resolvedName = master?.name || formatRetailProductName(rawName || 'Produk');
      const resolvedSize = sanitizeLabelVariant(master?.variant || rawSize);
      const resolvedPrice = Number(rawPrice) > 0 ? rawPrice : master?.price || '0';

      return {
        id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        name: resolvedName,
        size: resolvedSize,
        sku: cleanSku,
        price: resolvedPrice,
        qty: Math.max(1, parsedQty),
      };
    });

    setQueue((prev) => [...newItems, ...prev]);
    setImportModalOpen(false);
    notify(`${newItems.length} produk ditambahkan ke antrean cetak.`, 'success');
  };

  const samplePreviewItem: ThermalPrintItem = useMemo(() => {
    if (queue[0]) return queue[0];
    const firstCatalog = Array.from(catalogBySkuMap.values()).find((it) => Number(it.price) > 0);
    if (firstCatalog) {
      return {
        name: firstCatalog.name,
        size: firstCatalog.variant,
        sku: firstCatalog.sku,
        price: firstCatalog.price,
      };
    }
    return {
      name: 'Mirei Top Blue',
      size: 'S',
      sku: 'CF26LTN95BUC',
      price: '525000',
    };
  }, [queue, catalogBySkuMap]);

  return (
    <div className={embedded ? 'w-full max-w-full space-y-4' : 'w-full max-w-full p-2 sm:p-4 lg:p-6 space-y-5 pb-24'}>
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Pencetak Label Barcode &amp; QR Thermal
            </h1>
            <PageInfoButton title="Info Cetak Barcode Thermal">
              <p>
                Cetak langsung via thermal printer roll dengan pengaturan font, ukuran &amp; kalibrasi posisi global.
              </p>
            </PageInfoButton>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              50×20 mm
            </span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              {config.lineMode === '1' ? '1 Line (Single)' : '2 Line (Twin)'}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={isPrinting || expandedPrintList.length === 0}
          onClick={handleTriggerPrint}
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Printer className="w-4 h-4" />
          <span>{isPrinting ? 'Menyiapkan...' : `Cetak Barcode (${expandedPrintList.length} Stiker)`}</span>
        </button>
      </div>

      {/* Main Grid: Left Controls (7 cols) + Right Realtime Preview (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Sub-Tab Selector */}
          <div className="bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex gap-1 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'queue'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              <span>Antrean Cetak</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                  activeTab === 'queue' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {queue.length} SKU ({expandedPrintList.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Atur Layout &amp; Font 50×20</span>
            </button>
          </div>

          {activeTab === 'queue' && (
            <div className="flex flex-col gap-5">
              {/* Product Search & Quick Add Box */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Pencarian Produk &amp; Varian Instan
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Ketik nama model atau SKU dari Master Produk, lalu klik varian untuk memasukkan ke antrean cetak.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowManualForm((v) => !v)}
                      className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      {showManualForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{showManualForm ? 'Tutup Manual' : 'Input Manual'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Import Excel / CSV</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv, .xlsx, .xls"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          handleFileSelect(e.target.files[0]);
                          e.target.value = '';
                        }
                      }}
                    />
                  </div>
                </div>

                {/* Search + Category Filter */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Ketik nama produk (misal: Mirei Top, Darlene) atau SKU..."
                      className="w-full pl-10 pr-20 py-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        Bersihkan
                      </button>
                    )}
                  </div>
                  {categoriesList.length > 0 && (
                    <select
                      value={searchCategoryFilter}
                      onChange={(e) => setSearchCategoryFilter(e.target.value)}
                      className="px-3 py-2.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 outline-none"
                    >
                      <option value="ALL">Semua Kategori</option>
                      {categoriesList.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Search Results Grouped */}
                {searchQuery.trim() !== '' && (
                  <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-1">
                    {searchResults.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                        Tidak ditemukan produk dengan kata kunci &ldquo;<b>{searchQuery}</b>&rdquo;. Gunakan <b>Input Manual</b> atau <b>Import Excel</b>.
                      </div>
                    ) : (
                      searchResults.map((group) => (
                        <div
                          key={group.productName}
                          className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                {group.productName}
                              </span>
                              {group.category && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                                  {group.category}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400">
                                ({group.variants.length} varian)
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAddAllVariants(group)}
                              className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 transition-all cursor-pointer"
                            >
                              + Tambah Semua Varian ({group.variants.length})
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {group.variants.map((v) => {
                              const formattedPrice = formatLabelPriceDisplay(v.price, config as any);
                              const inQueueQty = getQueueQtyForSku(v.sku);
                              return (
                                <div
                                  key={v.sku}
                                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                                    inQueueQty > 0
                                      ? 'bg-indigo-50/70 border-indigo-300 dark:bg-indigo-950/30 dark:border-indigo-700'
                                      : 'bg-white dark:bg-slate-800 border-slate-200/80 dark:border-slate-700'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                      Size: {v.variant || 'Default'}
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                      <span className="font-mono text-[10px] text-slate-500 font-semibold">
                                        {v.sku}
                                      </span>
                                      <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                                        &bull; {formattedPrice || 'Rp 0'}
                                      </span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => handleAddVariantToQueue(v)}
                                    className={`shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${
                                      inQueueQty > 0
                                        ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                                        : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-100'
                                    }`}
                                  >
                                    {inQueueQty > 0 ? (
                                      <>
                                        <Check className="w-3 h-3" />
                                        <span>{inQueueQty} +</span>
                                      </>
                                    ) : (
                                      <span>+ Tambah</span>
                                    )}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Collapsible Manual Input Form */}
                {showManualForm && (
                  <form
                    onSubmit={handleAddManual}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-12 gap-3"
                  >
                    <div className="sm:col-span-8">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Nama Produk
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Mirei Top Blue"
                        value={manualForm.name}
                        onChange={(e) => setManualForm({ ...manualForm, name: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Size / Ukuran
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: S, M, XL"
                        value={manualForm.size}
                        onChange={(e) => setManualForm({ ...manualForm, size: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Kode SKU / Barcode
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: CF26LTN95BUC"
                        value={manualForm.sku}
                        onChange={(e) => setManualForm({ ...manualForm, sku: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Harga (Angka)
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: 525000"
                        value={manualForm.price}
                        onChange={(e) => setManualForm({ ...manualForm, price: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Jumlah Stiker
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={manualForm.qty}
                        onChange={(e) => setManualForm({ ...manualForm, qty: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                    <div className="sm:col-span-12 flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowManualForm(false)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                      >
                        Masukkan ke Antrean
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Queue Table */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>Daftar Antrean Cetak</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {queue.length} SKU
                      </span>
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Total stiker siap cetak: <b>{expandedPrintList.length.toLocaleString('id-ID')} stiker</b>
                    </p>
                  </div>

                  {queue.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setQueue([]);
                        notify('Antrean cetak dikosongkan.', 'info');
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Kosongkan</span>
                    </button>
                  )}
                </div>

                {queue.length === 0 ? (
                  <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2">
                    <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center font-mono font-bold">
                      |||
                    </div>
                    <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
                      Antrean cetak masih kosong
                    </div>
                    <p className="text-xs text-slate-400 max-w-sm">
                      Cari produk di atas, tambah manual, atau import file Excel/CSV untuk mulai mencetak label barcode/QR.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 font-bold text-[11px]">
                          <th className="py-2 px-2.5">No</th>
                          <th className="py-2 px-2.5">Produk &amp; Size</th>
                          <th className="py-2 px-2.5">Kode SKU</th>
                          <th className="py-2 px-2.5">Harga</th>
                          <th className="py-2 px-2.5 text-center">Jumlah</th>
                          <th className="py-2 px-2.5 text-right">Hapus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                        {queue.map((item, idx) => (
                          <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-2.5 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                            <td className="py-2.5 px-2.5">
                              <div className="font-bold text-slate-900 dark:text-white">{item.name}</div>
                              {item.size && (
                                <span className="text-[10px] text-slate-500 font-semibold">Size: {item.size}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono font-bold text-slate-700 dark:text-slate-300">
                              {item.sku}
                            </td>
                            <td className="py-2.5 px-2.5 font-bold text-slate-900 dark:text-slate-100">
                              {formatLabelPriceDisplay(item.price, config as any) || '-'}
                            </td>
                            <td className="py-2.5 px-2.5">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQueue((prev) =>
                                      prev.map((qIt, qIdx) =>
                                        qIdx === idx ? { ...qIt, qty: Math.max(1, qIt.qty - 1) } : qIt
                                      )
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={item.qty}
                                  onChange={(e) => {
                                    const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                                    setQueue((prev) =>
                                      prev.map((qIt, qIdx) => (qIdx === idx ? { ...qIt, qty: val } : qIt))
                                    );
                                  }}
                                  className="w-12 py-1 text-center font-bold font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQueue((prev) =>
                                      prev.map((qIt, qIdx) =>
                                        qIdx === idx ? { ...qIt, qty: qIt.qty + 1 } : qIt
                                      )
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => setQueue((prev) => prev.filter((_, qIdx) => qIdx !== idx))}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                title="Hapus dari antrean"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs">
              <ThermalLabelSettingsPanel
                config={config}
                setConfig={handleSetConfig}
                onReset={() => {
                  handleSetConfig(DEFAULT_THERMAL_BARCODE_CONFIG);
                  notify('Pengaturan label thermal dikembalikan ke standar default.', 'info');
                }}
              />
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Sticky Live Preview */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col gap-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Pratinjau Nyata Stiker</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ukuran fisik: <b>50 × 20 mm</b> ({config.lineMode === '1' ? '1 Line' : '2 Line Twin'})
                </p>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                {[
                  { val: 1, label: '1x' },
                  { val: 1.5, label: '1.5x' },
                  { val: 2, label: '2x' },
                ].map((z) => (
                  <button
                    key={z.val}
                    type="button"
                    onClick={() => setPreviewZoom(z.val)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      previewZoom === z.val
                        ? 'bg-white dark:bg-slate-700 shadow-xs text-slate-900 dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    {z.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-200/80 dark:bg-slate-950 rounded-xl p-5 flex flex-col items-center justify-center min-h-[170px] overflow-auto border border-slate-300/70 dark:border-slate-800 shadow-inner">
              {config.lineMode === '1' ? (
                <SingleThermalLabel item={samplePreviewItem} config={config} zoom={previewZoom} isPreview={true} />
              ) : (
                <div className="flex flex-row items-center justify-center gap-2">
                  <SingleThermalLabel
                    item={samplePreviewItem}
                    config={config}
                    zoom={previewZoom * 0.85}
                    isPreview={true}
                  />
                  <SingleThermalLabel
                    item={queue[1] || samplePreviewItem}
                    config={config}
                    zoom={previewZoom * 0.85}
                    isPreview={true}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={isPrinting || expandedPrintList.length === 0}
                onClick={handleTriggerPrint}
                className="w-full py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{isPrinting ? 'Menyiapkan...' : `Cetak Sekarang (${expandedPrintList.length} Stiker)`}</span>
              </button>
              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                Mencetak langsung di tab aktif melalui frame terisolasi tanpa membuka tab browser baru.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Column Mapping Modal for Excel/CSV Import */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Konfirmasi Kolom File ({importFileName})
                </h3>
                <p className="text-xs text-slate-500">
                  Ditemukan {importRawRows.length.toLocaleString('id-ID')} baris data produk.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {[
                { key: 'name' as const, label: 'Kolom Nama Produk', empty: '-- Pilih Kolom --' },
                { key: 'sku' as const, label: 'Kolom SKU / Barcode', empty: '-- Pilih Kolom --' },
                { key: 'size' as const, label: 'Kolom Size / Varian', empty: '-- Opsional --' },
                { key: 'price' as const, label: 'Kolom Harga', empty: '-- Opsional / Ambil Master --' },
                { key: 'qty' as const, label: 'Kolom Jumlah Stiker', empty: '-- Default 1 Stiker --' },
              ].map((field) => (
                <div key={field.key}>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">{field.label}</label>
                  <select
                    value={columnMap[field.key]}
                    onChange={(e) => setColumnMap({ ...columnMap, [field.key]: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold outline-none"
                  >
                    <option value="">{field.empty}</option>
                    {importHeaders.map((h, i) => (
                      <option key={`${h}-${i}`} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Masukkan ke Antrean
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CetakBarcodeProdukView;
