import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { NumberInput } from './common/NumberInput';
import QRCode from 'qrcode';
import {
  Printer,
  Plus,
  Trash2,
  Search,
  Upload,
  Layers,
  Sparkles,
  QrCode,
  FileSpreadsheet,
} from 'lucide-react';
import { ProductItem, UserSession } from '../types';
import {
  ProductBarcodeItem,
  BarcodeCustomizerSettings,
  DEFAULT_BARCODE_SETTINGS,
  formatProductPriceWithTag,
  getProductMasterPrice,
  parseBarcodeProductInfo,
  isRealSize,
} from './CetakBarcode/types';
import { extractSizeFromSku } from '../utils/sortUtils';
import { TabInputManual } from './CetakBarcode/TabInputManual';
import { TabKatalogMultiSelect } from './CetakBarcode/TabKatalogMultiSelect';
import { TabImportCsv } from './CetakBarcode/TabImportCsv';
import { LabelCustomizerPreview } from './CetakBarcode/LabelCustomizerPreview';

const SETTINGS_KEY = 'wms_barcode_print_settings_v3';
const QUEUE_STORAGE_KEY = 'wms_barcode_print_queue_v3';

interface CetakBarcodeProdukViewProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  embedded?: boolean;
}

export const CetakBarcodeProdukView: React.FC<CetakBarcodeProdukViewProps> = ({
  session,
  productCatalog = [],
  onShowToast,
  embedded = false,
}) => {
  // Navigation Tabs: 'catalog_multi' | 'manual' | 'import'
  const [activeTab, setActiveTab] = useState<'catalog_multi' | 'manual' | 'import'>('catalog_multi');

  // Customizer Settings
  const [settings, setSettings] = useState<BarcodeCustomizerSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      if (saved) return { ...DEFAULT_BARCODE_SETTINGS, ...JSON.parse(saved) };
    } catch (e) {
      console.error('Failed to load barcode print settings:', e);
    }
    return DEFAULT_BARCODE_SETTINGS;
  });

  const updateSettings = useCallback((patch: Partial<BarcodeCustomizerSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch (e) {
        console.error('Failed to save barcode print settings:', e);
      }
      return next;
    });
  }, []);

  // Print Queue
  const [queue, setQueue] = useState<ProductBarcodeItem[]>(() => {
    try {
      const saved = localStorage.getItem(QUEUE_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Failed to load queue:', e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
    } catch (e) {
      console.error('Failed to save queue:', e);
    }
  }, [queue]);

  // Form State for Manual Input Tab
  const [formSku, setFormSku] = useState('');
  const [formNama, setFormNama] = useState('');
  const [formSize, setFormSize] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formLokasi, setFormLokasi] = useState('');
  const [formCopies, setFormCopies] = useState<number>(1);

  // Queue Filter & Preview
  const [queueSearchQuery, setQueueSearchQuery] = useState('');
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const [isPrinting, setIsPrinting] = useState(false);
  const [qrCache, setQrCache] = useState<Record<string, string>>({});

  // Catalog Map lookup by SKU lowercase
  const catalogMap = useMemo(() => {
    const map = new Map<string, ProductItem>();
    productCatalog.forEach((p) => {
      const k = String(p.k || (p as any).sku || '').toLowerCase().trim();
      if (k) map.set(k, p);
    });
    return map;
  }, [productCatalog]);

  // Generate QR Data URLs
  const generateQrDataUrl = useCallback(async (text: string): Promise<string> => {
    try {
      return await QRCode.toDataURL(String(text || ' '), {
        errorCorrectionLevel: 'M',
        margin: 0,
        scale: 4,
        color: { dark: '#000000', light: '#ffffff' },
      });
    } catch (err) {
      console.error('Error generating QR:', err);
      return '';
    }
  }, []);

  // Sync QR Cache for queue items (safe effect without recursive re-triggers)
  useEffect(() => {
    const unCached = queue.filter((i) => i && i.sku && !qrCache[String(i.sku)]);
    if (unCached.length === 0) return;

    let isMounted = true;
    (async () => {
      const newEntries: Record<string, string> = {};
      for (const item of unCached) {
        const skuStr = String(item.sku || '');
        if (skuStr && !newEntries[skuStr] && !qrCache[skuStr]) {
          const url = await generateQrDataUrl(skuStr);
          newEntries[skuStr] = url || 'FAILED';
        }
      }
      if (isMounted && Object.keys(newEntries).length > 0) {
        setQrCache((prev) => ({ ...prev, ...newEntries }));
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [queue, generateQrDataUrl]);

  // Queue stats
  const selectedItems = useMemo(() => queue.filter((i) => i.selected !== false), [queue]);
  const totalSelectedCopies = useMemo(
    () => selectedItems.reduce((acc, i) => acc + (i.copies || 1), 0),
    [selectedItems]
  );
  const totalAllCopies = useMemo(() => queue.reduce((acc, i) => acc + (i.copies || 1), 0), [queue]);

  const filteredQueue = useMemo(() => {
    if (!queueSearchQuery.trim()) return queue;
    const q = queueSearchQuery.toLowerCase().trim();
    return queue.filter(
      (item) =>
        String(item.sku || '').toLowerCase().includes(q) ||
        String(item.nama || '').toLowerCase().includes(q) ||
        String(item.size || '').toLowerCase().includes(q) ||
        (item.lokasi && String(item.lokasi).toLowerCase().includes(q))
    );
  }, [queue, queueSearchQuery]);

  // Preview current item
  const currentPreviewItem = selectedItems[previewIndex] || selectedItems[0] || queue[0] || null;

  // Add Single Item to Queue
  const handleAddToQueue = (newItem: Omit<ProductBarcodeItem, 'id' | 'selected'>) => {
    const skuClean = String(newItem.sku || '').trim();
    if (!skuClean) return;
    setQueue((prev) => {
      const existingIdx = prev.findIndex(
        (i) => String(i.sku || '').toLowerCase() === skuClean.toLowerCase()
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          copies: updated[existingIdx].copies + newItem.copies,
          nama: newItem.nama || updated[existingIdx].nama,
          size: newItem.size || updated[existingIdx].size,
          price: newItem.price !== undefined ? newItem.price : updated[existingIdx].price,
          lokasi: newItem.lokasi || updated[existingIdx].lokasi,
          selected: true,
        };
        return updated;
      } else {
        return [
          {
            ...newItem,
            sku: skuClean,
            id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            selected: true,
          },
          ...prev,
        ];
      }
    });
    onShowToast?.(`Berhasil menambahkan ${skuClean} (${newItem.copies} stiker)`, 'success');
  };

  // Add Multiple Items to Queue
  const handleAddMultipleToQueue = (newItems: Omit<ProductBarcodeItem, 'id' | 'selected'>[]) => {
    setQueue((prev) => {
      const map = new Map<string, ProductBarcodeItem>();
      prev.forEach((item) => {
        const k = String(item.sku || '').toLowerCase().trim();
        if (k) map.set(k, { ...item });
      });

      newItems.forEach((newItem) => {
        const key = String(newItem.sku || '').toLowerCase().trim();
        if (!key) return;
        if (map.has(key)) {
          const exist = map.get(key)!;
          exist.copies += newItem.copies;
          if (newItem.nama) exist.nama = newItem.nama;
          if (newItem.size) exist.size = newItem.size;
          if (newItem.price !== undefined) exist.price = newItem.price;
          if (newItem.lokasi) exist.lokasi = newItem.lokasi;
          exist.selected = true;
        } else {
          map.set(key, {
            ...newItem,
            sku: String(newItem.sku || '').trim(),
            id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            selected: true,
          });
        }
      });

      return Array.from(map.values());
    });
  };

  // Queue Operations
  const handleToggleSelect = (id: string) => {
    setQueue((prev) =>
      prev.map((i) => (i.id === id ? { ...i, selected: i.selected === false } : i))
    );
  };

  const handleSelectAll = (select: boolean) => {
    setQueue((prev) => prev.map((i) => ({ ...i, selected: select })));
  };

  const handleUpdateCopies = (id: string, delta: number) => {
    setQueue((prev) =>
      prev.map((i) => {
        if (i.id === id) {
          const next = Math.max(1, (i.copies || 1) + delta);
          return { ...i, copies: next };
        }
        return i;
      })
    );
  };

  const handleSetCopies = (id: string, copies: number) => {
    setQueue((prev) =>
      prev.map((i) => (i.id === id ? { ...i, copies: Math.max(1, copies) } : i))
    );
  };

  const handleDeleteItem = (id: string) => {
    setQueue((prev) => prev.filter((i) => i.id !== id));
  };

  const handleDeleteSelected = () => {
    setQueue((prev) => prev.filter((i) => i.selected === false));
    onShowToast?.('Item terpilih berhasil dihapus dari antrean.', 'info');
  };

  const handleClearQueue = () => {
    setQueue([]);
    setPreviewIndex(0);
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify([]));
    } catch {}
    onShowToast?.('Antrean cetak telah dikosongkan.', 'info');
  };

  // Print Execution Engine
  const handlePrintBarcodes = async () => {
    let itemsToPrint = selectedItems;
    if (itemsToPrint.length === 0) {
      if (queue.length > 0) {
        itemsToPrint = queue;
        setQueue((prev) => prev.map((item) => ({ ...item, selected: true })));
      } else {
        onShowToast?.('Antrean cetak kosong. Silakan tambahkan item terlebih dahulu.', 'warning');
        return;
      }
    }

    setIsPrinting(true);
    onShowToast?.(`Mempersiapkan ${itemsToPrint.reduce((a, b) => a + (b.copies || 1), 0)} lembar stiker barcode...`, 'info');

    try {
      // 1. Ensure all QR images are ready
      const qrDataMap: Record<string, string> = { ...qrCache };
      for (const item of itemsToPrint) {
        if (!qrDataMap[item.sku]) {
          qrDataMap[item.sku] = await generateQrDataUrl(item.sku);
        }
      }
      setQrCache(qrDataMap);

      // 2. Derive Layout and Sizing Variables
      const isLandscape = settings.printOrientation === 'landscape';
      const pageOrientationKeyword = isLandscape ? ' landscape' : ' portrait';
      const stickerW = isLandscape ? '50mm' : '20mm';
      const stickerH = isLandscape ? '20mm' : '50mm';
      const rotationAngle = settings.rotationAngle ?? (settings.isRotated180 ? 180 : 0);

      const qrMmSize =
        settings.qrSizePreset === 'small'
          ? '11.5mm'
          : settings.qrSizePreset === 'large'
          ? '15.0mm'
          : settings.qrSizePreset === 'xlarge'
          ? '16.5mm'
          : '13.5mm';

      const titlePt =
        settings.titleFontSizePreset === 'small'
          ? '7.5pt'
          : settings.titleFontSizePreset === 'large'
          ? '9.8pt'
          : settings.titleFontSizePreset === 'xlarge'
          ? '11pt'
          : '8.8pt';

      const variantPt =
        settings.titleFontSizePreset === 'small'
          ? '7.0pt'
          : settings.titleFontSizePreset === 'large'
          ? '8.8pt'
          : settings.titleFontSizePreset === 'xlarge'
          ? '9.8pt'
          : '8.0pt';

      const pricePt =
        settings.priceFontSizePreset === 'small'
          ? '9.5pt'
          : settings.priceFontSizePreset === 'large'
          ? '13.5pt'
          : settings.priceFontSizePreset === 'xlarge'
          ? '15.5pt'
          : '11.5pt';

      const titleWeight = Number(settings.titleFontWeight);
      const priceWeight = Number(settings.priceFontWeight);

      // 3. Build HTML for Printable Labels
      const stickerHtmlList: string[] = [];

      itemsToPrint.forEach((item) => {
        const qrUrl = qrDataMap[item.sku] || '';
        const copies = Math.max(1, item.copies || 1);

        const parsed = parseBarcodeProductInfo(
          item.nama,
          item.size,
          settings.showProductName,
          settings.showSize
        );

        const skuKey = String(item.sku || '').toLowerCase().trim();
        const effectivePrice =
          item.price || (skuKey ? getProductMasterPrice(catalogMap.get(skuKey)) : 0);
        const priceText = formatProductPriceWithTag(
          effectivePrice,
          settings.priceTagMode,
          settings.customPricePrefix
        );

        const labelContent = `
          <div class="sticker-card ${isLandscape ? 'mode-landscape' : 'mode-portrait'} ${
          settings.isRotated180 ? 'rotated-180' : ''
        }">
            <div class="qr-box">
              <img src="${qrUrl}" alt="${escapeHtml(item.sku)}" class="qr-img" />
            </div>
            <div class="info-box">
              ${
                settings.titleLayoutMode === 'single'
                  ? `<div class="title-text" style="font-size: ${titlePt}; font-weight: ${titleWeight};">
                      ${escapeHtml([parsed.titleLine, parsed.variantLine].filter(Boolean).join(' - '))}
                     </div>`
                  : `
                    ${
                      parsed.titleLine
                        ? `<div class="title-text" style="font-size: ${titlePt}; font-weight: ${titleWeight};">${escapeHtml(
                            parsed.titleLine
                          )}</div>`
                        : ''
                    }
                    ${
                      parsed.variantLine
                        ? `<div class="variant-text" style="font-size: ${variantPt}; font-weight: ${
                            titleWeight > 600 ? 600 : 500
                          };">${escapeHtml(parsed.variantLine)}</div>`
                        : ''
                    }
                  `
              }
              <div class="sku-text">
                <span>${escapeHtml(item.sku)}</span>
                ${
                  settings.showLocation && item.lokasi
                    ? `<span class="location-tag">[${escapeHtml(item.lokasi)}]</span>`
                    : ''
                }
              </div>
              ${
                settings.showPrice && priceText
                  ? `<div class="price-text" style="font-size: ${pricePt}; font-weight: ${priceWeight};">${escapeHtml(
                      priceText
                    )}</div>`
                  : ''
              }
            </div>
          </div>
        `;

        for (let i = 0; i < copies; i++) {
          stickerHtmlList.push(labelContent);
        }
      });

      // 4. Main Document Print Container Fallback
      let printContainer = document.getElementById('wms-print-container-barcode');
      if (!printContainer) {
        printContainer = document.createElement('div');
        printContainer.id = 'wms-print-container-barcode';
        document.body.appendChild(printContainer);
      }

      let printStyleTag = document.getElementById('wms-print-style-barcode');
      if (!printStyleTag) {
        printStyleTag = document.createElement('style');
        printStyleTag.id = 'wms-print-style-barcode';
        document.head.appendChild(printStyleTag);
      }
      printStyleTag.innerHTML = `
        @media print {
          body > *:not(#wms-print-container-barcode) {
            display: none !important;
          }
          #wms-print-container-barcode {
            display: block !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
          @page {
            size: ${stickerW} ${stickerH}${pageOrientationKeyword};
            margin: 0mm !important;
          }
        }
        @media screen {
          #wms-print-container-barcode {
            display: none !important;
          }
        }
      `;
      printContainer.innerHTML = stickerHtmlList.join('');

      // 5. Create Hidden IFrame
      let iframe = document.getElementById('barcode-thermal-print-iframe') as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = 'barcode-thermal-print-iframe';
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '1px';
        iframe.style.height = '1px';
        iframe.style.opacity = '0.01';
        iframe.style.pointerEvents = 'none';
        document.body.appendChild(iframe);
      }

      const doc = iframe.contentWindow?.document || iframe.contentDocument;
      if (doc) {
        doc.open();
        doc.write(`
          <!DOCTYPE html>
          <html lang="id">
          <head>
            <meta charset="utf-8" />
            <meta name="color-scheme" content="light" />
            <title>Cetak Barcode Produk</title>
            <link rel="preconnect" href="https://fonts.googleapis.com">
            <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
            <link href="https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700;800;900&family=JetBrains+Mono:wght@600;700&display=swap" rel="stylesheet">
            <style>
              :root {
                color-scheme: light !important;
              }
              @page {
                size: ${stickerW} ${stickerH}${pageOrientationKeyword};
                margin: 0mm !important;
              }
              * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              html, body {
                width: 100%;
                height: 100%;
                background: #ffffff !important;
                color: #000000 !important;
                color-scheme: light !important;
                font-family: 'Quicksand', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              }
              .sticker-card {
                width: ${stickerW};
                height: ${stickerH};
                margin: 0 auto !important;
                page-break-after: always;
                break-after: page;
                overflow: hidden;
                background: #fff;
                display: flex;
                align-items: center;
                box-sizing: border-box;
                ${rotationAngle ? `transform: rotate(${rotationAngle}deg); transform-origin: center center;` : ''}
              }
              .sticker-card:last-child {
                page-break-after: auto;
                break-after: auto;
              }
              .sticker-card.mode-landscape {
                flex-direction: row;
                justify-content: flex-start;
                padding: 1mm 1.5mm 1mm 1.5mm;
              }
              .sticker-card.mode-portrait {
                flex-direction: column;
                justify-content: center;
                text-align: center;
                padding: 1.5mm 1mm;
              }
              .qr-box {
                width: ${qrMmSize};
                height: ${qrMmSize};
                flex-shrink: 0;
                display: flex;
                align-items: center;
                justify-content: center;
              }
              .mode-landscape .qr-box {
                margin-right: 1.5mm;
              }
              .mode-portrait .qr-box {
                margin-bottom: 1.5mm;
              }
              .qr-img {
                width: 100%;
                height: 100%;
                object-fit: contain;
                image-rendering: pixelated;
              }
              .info-box {
                flex: 1;
                min-width: 0;
                display: flex;
                flex-direction: column;
                justify-content: center;
                overflow: hidden;
              }
              .mode-landscape .info-box {
                text-align: left;
              }
              .mode-portrait .info-box {
                text-align: center;
              }
              .title-text {
                color: #000;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                line-height: 1.15;
                letter-spacing: -0.01em;
              }
              .variant-text {
                color: #111;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                line-height: 1.15;
                margin-top: 0.2mm;
                letter-spacing: -0.01em;
              }
              .sku-text {
                font-family: 'JetBrains Mono', monospace;
                font-size: 6.8pt;
                font-weight: 700;
                color: #333;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                line-height: 1.1;
                margin: 0.3mm 0;
              }
              .location-tag {
                font-size: 6pt;
                font-weight: 800;
                color: #555;
                margin-left: 0.5mm;
              }
              .price-text {
                color: #000;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                line-height: 1.1;
                letter-spacing: -0.01em;
                margin-top: 0.2mm;
              }
            </style>
          </head>
          <body>
            ${stickerHtmlList.join('')}
          </body>
          </html>
        `);
        doc.close();
      }

      setTimeout(() => {
        setIsPrinting(false);
        let printAttempted = false;
        try {
          if (iframe.contentWindow) {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            printAttempted = true;
          }
        } catch (err) {
          console.warn('Iframe print failed:', err);
        }

        if (!printAttempted) {
          try {
            window.print();
          } catch (err) {
            console.warn('Window print failed:', err);
          }
        }
      }, 300);
    } catch (err) {
      console.error('Print execution failed:', err);
      setIsPrinting(false);
      onShowToast?.('Gagal menjalankan proses cetak printer thermal.', 'error');
    }
  };

  function escapeHtml(str: string): string {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  return (
    <div className={embedded ? 'w-full max-w-full space-y-4' : 'p-3 sm:p-5 w-full max-w-full space-y-4 sm:space-y-6'}>
      {/* ========================================================= */}
      {/* 1. HEADER SECTION & QUICK ACTIONS                         */}
      {/* ========================================================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-xs transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-xl border border-indigo-200 dark:border-indigo-800/60">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
                  Cetak Barcode Produk (50×20 mm)
                </h2>
                <span className="px-2 py-0.5 text-[10px] font-black uppercase bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-md">
                  Thermal Direct Label
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cetak barcode satuan, multi-choice master katalog produk, atau import massal Excel/CSV.
              </p>
            </div>
          </div>

          {/* Quick Stat Badges & Print Action */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-center">
              <div className="text-[10px] font-bold text-slate-500">Antrean SKU</div>
              <div className="text-sm font-black text-slate-900 dark:text-white font-mono">
                {queue.length} <span className="text-[11px] font-semibold text-slate-400">item</span>
              </div>
            </div>

            <div className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 rounded-xl text-center">
              <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300">Total Stiker</div>
              <div className="text-sm font-black text-indigo-700 dark:text-indigo-300 font-mono">
                {totalSelectedCopies}{' '}
                <span className="text-[11px] font-semibold text-indigo-500/80">/ {totalAllCopies} pcs</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePrintBarcodes}
              disabled={queue.length === 0 || isPrinting}
              className="flex-1 sm:flex-none px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            >
              <Printer className="w-4 h-4" />
              <span>
                {isPrinting
                  ? 'Menyiapkan...'
                  : `Cetak ${totalSelectedCopies > 0 ? totalSelectedCopies : totalAllCopies} Stiker`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 2. DUA KOLOM: INPUT PRODUK & PREVIEW STIKER 50×20 MM      */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Left Column: 3 Input Modes (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
            {/* Input Navigation Tabs */}
            <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-1.5 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('catalog_multi')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  activeTab === 'catalog_multi'
                    ? 'bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>Pilih List Master Produk</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('manual')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  activeTab === 'manual'
                    ? 'bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Cetak Satuan / Ketik Manual</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  activeTab === 'import'
                    ? 'bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>Import CSV / Excel</span>
              </button>
            </div>

            <div className="p-4 sm:p-5">
              {/* TAB 1: LIST PRODUK MASTER MULTI-SELECT */}
              {activeTab === 'catalog_multi' && (
                <TabKatalogMultiSelect
                  productCatalog={productCatalog}
                  onAddMultipleToQueue={handleAddMultipleToQueue}
                  onShowToast={onShowToast}
                />
              )}

              {/* TAB 2: MANUAL SATUAN INPUT */}
              {activeTab === 'manual' && (
                <TabInputManual
                  productCatalog={productCatalog}
                  catalogMap={catalogMap}
                  onAddToQueue={handleAddToQueue}
                  formSku={formSku}
                  setFormSku={setFormSku}
                  formNama={formNama}
                  setFormNama={setFormNama}
                  formSize={formSize}
                  setFormSize={setFormSize}
                  formPrice={formPrice}
                  setFormPrice={setFormPrice}
                  formLokasi={formLokasi}
                  setFormLokasi={setFormLokasi}
                  formCopies={formCopies}
                  setFormCopies={setFormCopies}
                />
              )}

              {/* TAB 3: IMPORT EXCEL / CSV & TEMPLATE */}
              {activeTab === 'import' && (
                <TabImportCsv
                  catalogMap={catalogMap}
                  onAddMultipleToQueue={handleAddMultipleToQueue}
                  onShowToast={onShowToast}
                />
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Live Realistic Preview & Settings (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <LabelCustomizerPreview
            settings={settings}
            onUpdateSettings={updateSettings}
            currentPreviewItem={currentPreviewItem}
            previewIndex={previewIndex}
            setPreviewIndex={setPreviewIndex}
            totalSelectedItems={selectedItems.length}
            qrCache={qrCache}
            catalogMap={catalogMap}
          />
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. PRINT QUEUE TABLE (DAFTAR ANTREAN CETAK BARCODE)       */}
      {/* ========================================================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        {/* Table Action Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              Daftar Antrean Cetak
            </h2>
            <span className="px-2.5 py-0.5 text-xs font-black bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded-full">
              {queue.length} SKU / {totalSelectedCopies} Lembar Terpilih
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={queueSearchQuery}
                onChange={(e) => setQueueSearchQuery(e.target.value)}
                placeholder="Cari dalam antrean..."
                className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-purple-500 w-44"
              />
            </div>

            <button
              type="button"
              onClick={() => handleSelectAll(true)}
              className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold cursor-pointer transition-colors"
            >
              Pilih Semua
            </button>

            <button
              type="button"
              onClick={handleDeleteSelected}
              className="px-2.5 py-1.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 hover:bg-red-100 text-red-600 dark:text-red-300 rounded-lg text-xs font-bold cursor-pointer transition-colors flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Terpilih</span>
            </button>

            <button
              type="button"
              onClick={handleClearQueue}
              className="px-2.5 py-1.5 text-slate-400 hover:text-red-500 text-xs font-bold cursor-pointer transition-colors"
            >
              Kosongkan Antrean
            </button>
          </div>
        </div>

        {/* Table Content */}
        {filteredQueue.length === 0 ? (
          <div className="p-8 sm:p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 mx-auto flex items-center justify-center mb-3">
              <QrCode className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Antrean Cetak Barcode Kosong
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              Pilih produk dari list katalog di atas, gunakan input manual satuan, atau import massal dari file Excel/CSV.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 font-black uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={queue.length > 0 && selectedItems.length === queue.length}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="rounded text-purple-600 focus:ring-purple-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3 w-16">QR</th>
                  <th className="py-3 px-3">SKU Produk</th>
                  <th className="py-3 px-3">Nama Produk &amp; Varian</th>
                  <th className="py-3 px-3">Size</th>
                  <th className="py-3 px-3">Harga</th>
                  <th className="py-3 px-3">Lokasi Rak</th>
                  <th className="py-3 px-3 text-center w-36">Jumlah Stiker</th>
                  <th className="py-3 px-4 text-right w-16">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {filteredQueue.map((item) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-purple-50/30 dark:hover:bg-purple-950/20 transition-colors ${
                      item.selected !== false ? 'bg-purple-50/10' : 'opacity-60'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={item.selected !== false}
                        onChange={() => handleToggleSelect(item.id)}
                        className="rounded text-purple-600 focus:ring-purple-500 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <div className="w-9 h-9 bg-white p-0.5 rounded border border-slate-200 shadow-2xs flex items-center justify-center">
                        {qrCache[item.sku] ? (
                          <img
                            src={qrCache[item.sku]}
                            alt="QR"
                            className="w-full h-full object-contain [image-rendering:pixelated]"
                          />
                        ) : (
                          <QrCode className="w-5 h-5 text-slate-300" />
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-black text-slate-900 dark:text-white font-mono">
                      {item.sku}
                    </td>
                    <td className="py-3 px-3 max-w-[200px] truncate" title={item.nama}>
                      {item.nama || '-'}
                    </td>
                    <td className="py-3 px-3">
                      {(() => {
                        const effectiveSize = isRealSize(item.size)
                          ? item.size
                          : extractSizeFromSku(item.sku) !== '-' && extractSizeFromSku(item.sku) !== 'Default'
                          ? extractSizeFromSku(item.sku)
                          : '';
                        return effectiveSize ? (
                          <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded font-bold">
                            {effectiveSize}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3">
                      {(() => {
                        const skuKey = String(item.sku || '').toLowerCase().trim();
                        const pr =
                          item.price || (skuKey ? getProductMasterPrice(catalogMap.get(skuKey)) : 0);
                        return pr ? (
                          <span className="font-black text-purple-700 dark:text-purple-300">
                            {formatProductPriceWithTag(pr, settings.priceTagMode, settings.customPricePrefix)}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3">
                      {item.lokasi ? (
                        <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded font-bold">
                          {item.lokasi}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateCopies(item.id, -1)}
                          className="w-7 h-7 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          -
                        </button>
                        <NumberInput
                          min={1}
                          value={item.copies}
                          selectOnFocus
                          onValueChange={(val) => handleSetCopies(item.id, Math.max(1, val))}
                          className="w-14 text-center py-1 font-black bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-xs text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateCopies(item.id, 1)}
                          className="w-7 h-7 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        title="Hapus dari antrean"
                      >
                        <Trash2 className="w-4 h-4" />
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
  );
};
export default CetakBarcodeProdukView;
