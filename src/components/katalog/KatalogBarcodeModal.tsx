import React, { useState, useEffect, useRef } from 'react';
import { NumberInput } from '../common/NumberInput';
import { X, Printer, QrCode, Check, Copy, SlidersHorizontal, Plus, Minus, Layers } from 'lucide-react';
import QRCode from 'qrcode';
import { KatalogItem, KatalogVariant } from '../../types';
import { isRealSize } from '../CetakBarcode/types';

interface KatalogBarcodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: KatalogItem | null;
  items?: KatalogItem[] | null; // Support multi-product barcode print
  onNotify: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

interface PrintableBarcodeEntry {
  nomor: string;
  catalog_name: string;
  nama_produk: string;
  price: string | number;
  warna: string;
  size: string;
  sku: string;
  qty: number;
  copies: number;
  qrDataUrl?: string;
}

export const KatalogBarcodeModal: React.FC<KatalogBarcodeModalProps> = ({
  isOpen,
  onClose,
  item,
  items,
  onNotify,
}) => {
  const [entries, setEntries] = useState<PrintableBarcodeEntry[]>([]);
  const [useQtyAsCopies, setUseQtyAsCopies] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const printAreaRef = useRef<HTMLDivElement>(null);

  // Siapkan data tiket barcode
  useEffect(() => {
    if (!isOpen) return;

    const targetList: KatalogItem[] = items && items.length > 0 ? items : item ? [item] : [];
    if (targetList.length === 0) return;

    const flatEntries: PrintableBarcodeEntry[] = [];
    targetList.forEach((prod) => {
      (prod.variants || []).forEach((v) => {
        flatEntries.push({
          nomor: prod.nomor || '-',
          catalog_name: prod.catalog_name || 'KATALOG',
          nama_produk: prod.deskripsi || 'Produk',
          price: prod.price || '',
          warna: v.warna || '-',
          size: v.size || 'Default',
          sku: v.sku || '-',
          qty: v.qty || 0,
          copies: useQtyAsCopies && v.qty > 0 ? v.qty : 1,
        });
      });
    });

    setIsGenerating(true);
    // Generate QR Code untuk setiap SKU
    Promise.all(
      flatEntries.map(async (entry) => {
        try {
          const qrText = entry.sku && entry.sku !== '-' ? entry.sku : `${entry.nama_produk}-${entry.warna}`;
          const qrUrl = await QRCode.toDataURL(qrText, {
            width: 240,
            margin: 0,
            errorCorrectionLevel: 'M',
            color: { dark: '#000000', light: '#ffffff' },
          });
          return { ...entry, qrDataUrl: qrUrl };
        } catch {
          return entry;
        }
      })
    )
      .then((res) => {
        setEntries(res);
        setIsGenerating(false);
      })
      .catch(() => {
        setEntries(flatEntries);
        setIsGenerating(false);
      });
  }, [isOpen, item, items, useQtyAsCopies]);

  if (!isOpen) return null;

  const totalLabels = entries.reduce((acc, e) => acc + (e.copies || 0), 0);

  const handleUpdateCopies = (index: number, delta: number) => {
    setEntries((prev) =>
      prev.map((e, i) => {
        if (i === index) {
          const next = Math.max(0, e.copies + delta);
          return { ...e, copies: next };
        }
        return e;
      })
    );
  };

  const handlePrint = () => {
    if (totalLabels === 0) {
      onNotify('Jumlah stiker yang akan dicetak adalah 0', 'warning');
      return;
    }

    // Bangun HTML cetak thermal 50x20mm murni
    const pagesHtml = entries
      .flatMap((entry) => {
        const copies = Math.max(0, entry.copies || 0);
        const qrTag = entry.qrDataUrl
          ? `<img src="${entry.qrDataUrl}" alt="QR" style="width: 14.5mm; height: 14.5mm; object-fit: contain; image-rendering: pixelated; display: block;" />`
          : `<div style="font-size: 7pt; font-weight: 700; text-align: center;">${escapeHtml(entry.sku)}</div>`;

        let rawPrice = String(entry.price || '').replace(/^Rp\s*/i, '').trim();
        let displayPrice = '';
        if (rawPrice) {
          displayPrice = rawPrice.startsWith('Rp') ? rawPrice : `Rp ${rawPrice}`;
        }

        const cleanSize = isRealSize(entry.size) ? String(entry.size).trim() : '';
        const cleanColor = entry.warna && entry.warna !== '-' ? String(entry.warna).trim() : '';

        return Array.from({ length: copies }).map(
          () => `
          <div class="thermal-page-wrapper">
            <div class="thermal-page-inner">
              <div class="thermal-qr-container">
                ${qrTag}
              </div>
              <div class="thermal-qr-divider"></div>
              <div class="thermal-info-container">
                <div class="thermal-info-top">
                  <div class="thermal-line-title" title="${escapeHtml(entry.nama_produk)}">${escapeHtml(entry.nama_produk)}</div>
                  ${(cleanColor || cleanSize) ? `
                  <div class="thermal-line-variant-row">
                    ${cleanColor
                      ? `<span class="thermal-line-variant" title="${escapeHtml(cleanColor)}">${escapeHtml(cleanColor)}</span>`
                      : `<span class="thermal-size-label">Size</span>`}
                    ${cleanSize ? `<span class="thermal-size-sep">|</span><span class="thermal-size-value">${escapeHtml(cleanSize)}</span>` : ''}
                  </div>` : ''}
                </div>
                <div class="thermal-info-hairline"></div>
                <div class="thermal-info-bottom">
                  <div class="thermal-line-sku">${escapeHtml(entry.sku)}</div>
                  ${displayPrice ? `<div class="thermal-line-price">${escapeHtml(displayPrice)}</div>` : ''}
                </div>
              </div>
            </div>
          </div>
        `
        );
      })
      .join('');

    // Buat iframe terisolasi agar TIDAK ADA duplikasi halaman dari parent document!
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.top = '-9999px';
    iframe.style.left = '-9999px';
    iframe.style.width = '50mm';
    iframe.style.height = '20mm';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) return;

    const fullHtml = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8">
          <meta name="color-scheme" content="light">
          <title>Cetak Barcode Produk 50x20mm</title>
          <link rel="preconnect" href="https://fonts.googleapis.com">
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
          <link href="https://fonts.googleapis.com/css2?family=Quicksand:wght@400;500;600;700&display=swap" rel="stylesheet">
          <style>
            :root {
              color-scheme: light !important;
            }
            @import url('https://fonts.googleapis.com/css2?family=Quicksand:wght@400;500;600;700&display=swap');
            @page {
              size: 50mm 20mm;
              margin: 0mm !important;
            }
            *, *::before, *::after {
              box-sizing: border-box !important;
              margin: 0;
              padding: 0;
            }
            html, body {
              width: 100% !important;
              min-width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              color: #000000 !important;
              color-scheme: light !important;
              font-family: 'Quicksand', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .thermal-page-wrapper {
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              position: relative !important;
              width: 100% !important;
              height: 20mm !important;
              max-height: 20mm !important;
              page-break-before: auto !important;
              page-break-after: always !important;
              page-break-inside: avoid !important;
              break-before: auto !important;
              break-after: page !important;
              break-inside: avoid !important;
              overflow: hidden !important;
              margin: 0 !important;
              padding: 0 !important;
              box-sizing: border-box !important;
            }
            .thermal-page-wrapper:last-child {
              page-break-after: auto !important;
              break-after: auto !important;
            }
            .thermal-page-inner {
              width: 50mm !important;
              height: 20mm !important;
              max-width: 50mm !important;
              max-height: 20mm !important;
              margin: 0 auto !important;
              box-sizing: border-box !important;
              padding: 0 2.0mm !important;
              display: flex !important;
              flex-direction: row !important;
              align-items: center !important;
              justify-content: flex-start !important;
              overflow: hidden !important;
              background: #ffffff !important;
              color: #000000 !important;
            }
            .thermal-qr-container {
              width: 14.5mm !important;
              height: 14.5mm !important;
              flex-shrink: 0 !important;
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              background: #ffffff !important;
            }
            .thermal-qr-divider {
              width: 0 !important;
              height: 14.5mm !important;
              border-left: 0.6pt solid #000000 !important;
              margin: 0 2.0mm !important;
              flex-shrink: 0 !important;
            }
            .thermal-info-container {
              flex: 1 !important;
              min-width: 0 !important;
              height: 14.5mm !important;
              display: flex !important;
              flex-direction: column !important;
              justify-content: space-between !important;
              overflow: hidden !important;
              text-align: left !important;
            }
            .thermal-info-top {
              display: flex !important;
              flex-direction: column !important;
              gap: 0.55mm !important;
              min-width: 0 !important;
              width: 100% !important;
            }
            .thermal-info-hairline {
              width: 100% !important;
              height: 0 !important;
              border-top: 0.45pt solid #000000 !important;
              flex-shrink: 0 !important;
            }
            .thermal-info-bottom {
              display: flex !important;
              flex-direction: column !important;
              gap: 0.45mm !important;
              min-width: 0 !important;
              width: 100% !important;
            }
            .thermal-line-title {
              font-family: 'Quicksand', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
              font-size: 7.5pt !important;
              font-weight: 700 !important;
              line-height: 1.05 !important;
              white-space: nowrap !important;
              overflow: hidden !important;
              text-overflow: ellipsis !important;
              color: #000000 !important;
              letter-spacing: -0.01em !important;
            }
            .thermal-line-variant-row {
              display: flex !important;
              align-items: baseline !important;
              justify-content: flex-start !important;
              gap: 0.8mm !important;
              width: 100% !important;
              min-width: 0 !important;
            }
            .thermal-line-variant {
              font-family: 'Quicksand', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
              font-size: 6.5pt !important;
              font-weight: 600 !important;
              line-height: 1.05 !important;
              white-space: nowrap !important;
              overflow: hidden !important;
              text-overflow: ellipsis !important;
              color: #000000 !important;
              min-width: 0 !important;
            }
            .thermal-size-label {
              font-family: 'Quicksand', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
              font-size: 6.5pt !important;
              font-weight: 600 !important;
              color: #000000 !important;
              line-height: 1.05 !important;
              flex-shrink: 0 !important;
              white-space: nowrap !important;
            }
            .thermal-size-sep {
              font-family: 'Quicksand', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
              font-size: 6.5pt !important;
              font-weight: 400 !important;
              line-height: 1.05 !important;
              color: #000000 !important;
              flex-shrink: 0 !important;
            }
            .thermal-size-value {
              font-family: 'Quicksand', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
              font-size: 6.5pt !important;
              font-weight: 800 !important;
              line-height: 1.05 !important;
              color: #000000 !important;
              flex-shrink: 0 !important;
              white-space: nowrap !important;
            }
            .thermal-line-sku {
              font-size: 6.2pt !important;
              font-weight: 600 !important;
              font-family: 'JetBrains Mono', monospace !important;
              white-space: nowrap !important;
              overflow: hidden !important;
              text-overflow: ellipsis !important;
              color: #000000 !important;
              line-height: 1.05 !important;
              letter-spacing: 0.25px !important;
            }
            .thermal-line-price {
              font-family: 'Quicksand', sans-serif !important;
              font-size: 9.2pt !important;
              font-weight: 800 !important;
              font-variant-numeric: tabular-nums !important;
              white-space: nowrap !important;
              overflow: hidden !important;
              text-overflow: ellipsis !important;
              color: #000000 !important;
              line-height: 1 !important;
              letter-spacing: -0.02em !important;
            }
          </style>
        </head>
        <body>
          ${pagesHtml}
        </body>
      </html>
    `;

    doc.open();
    doc.write(fullHtml);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 2000);
    }, 250);
  };

  const escapeHtml = (str: string) => {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header Modal */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <span>Cetak Barcode Thermal Produk</span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300 font-semibold">
                  Ukuran 50x20 mm
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {item ? `${item.deskripsi} (${entries.length} Varian)` : `${items?.length || 0} Produk dipilih`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar Pengaturan Salinan */}
        <div className="px-6 py-2.5 bg-slate-100/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={useQtyAsCopies}
                onChange={(e) => setUseQtyAsCopies(e.target.checked)}
                className="rounded text-violet-600 focus:ring-violet-500"
              />
              <span>Gunakan Jumlah Stok Fisik (Qty) Sebagai Jumlah Cetak</span>
            </label>
          </div>

          <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400 font-medium">
            <span>
              Total Barcode Varian: <strong className="text-slate-900 dark:text-slate-100">{entries.length}</strong>
            </span>
            <span>•</span>
            <span>
              Total Lembar Stiker: <strong className="text-violet-600 dark:text-violet-400">{totalLabels} pcs</strong>
            </span>
          </div>
        </div>

        {/* Isi Daftar SKU & Pengaturan Copies */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
            {entries.map((ent, idx) => (
              <div key={idx} className="p-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  {ent.qrDataUrl ? (
                    <img src={ent.qrDataUrl} alt="QR" className="w-12 h-12 rounded border border-slate-200 dark:border-slate-700 shrink-0 bg-white" />
                  ) : (
                    <div className="w-12 h-12 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                      <QrCode className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300">
                        {ent.catalog_name}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {ent.nama_produk}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {ent.warna} {isRealSize(ent.size) ? `/ ${ent.size}` : ''}
                      </span>
                      <span>•</span>
                      <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-violet-700 dark:text-violet-300 font-semibold">
                        {ent.sku}
                      </span>
                      <span>•</span>
                      <span>Stok: {ent.qty} pcs</span>
                      {ent.price && (
                        <>
                          <span>•</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">Rp {ent.price}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Kontrol Jumlah Cetak (Copies) */}
                <div className="flex items-center gap-1.5 shrink-0 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => handleUpdateCopies(idx, -1)}
                    className="w-7 h-7 flex items-center justify-center rounded-md bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <NumberInput
                    min={0}
                    value={ent.copies}
                    selectOnFocus
                    onValueChange={(val) => {
                      setEntries((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, copies: Math.max(0, val) } : item))
                      );
                    }}
                    className="w-12 text-center text-xs font-bold bg-transparent text-slate-900 dark:text-slate-100 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => handleUpdateCopies(idx, 1)}
                    className="w-7 h-7 flex items-center justify-center rounded-md bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Thermal Preview Card */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
              <span>Preview Desain Stiker Thermal 50×20 mm:</span>
            </h4>
            {entries[0] && (
              <div
                className="inline-block bg-white text-black border border-slate-300 shadow-xs rounded-xs overflow-hidden"
                style={{
                  width: '70mm',
                  height: '28mm',
                  padding: '0 2.8mm',
                  fontFamily: "'Quicksand', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                }}
              >
                <div className="flex items-center h-full">
                  <div
                    className="shrink-0 flex items-center justify-center bg-white"
                    style={{ width: '20.3mm', height: '20.3mm' }}
                  >
                    {entries[0].qrDataUrl ? (
                      <img
                        src={entries[0].qrDataUrl}
                        alt="QR"
                        className="w-full h-full object-contain block"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    ) : (
                      <QrCode className="w-8 h-8 text-slate-400" />
                    )}
                  </div>
                  <div
                    className="w-0 shrink-0"
                    style={{
                      height: '20.3mm',
                      borderLeft: '0.84pt solid #000000',
                      margin: '0 2.8mm',
                    }}
                  />
                  <div
                    className="flex-1 min-w-0 flex flex-col justify-between overflow-hidden text-left"
                    style={{ height: '20.3mm' }}
                  >
                    <div className="flex flex-col min-w-0" style={{ gap: '0.75mm' }}>
                      <div
                        className="font-bold text-black truncate"
                        style={{ fontSize: '10.5pt', lineHeight: 1.05, letterSpacing: '-0.01em' }}
                      >
                        {entries[0].nama_produk}
                      </div>
                      {(() => {
                        const previewColor = entries[0].warna && entries[0].warna !== '-' ? entries[0].warna.trim() : '';
                        const previewSize = isRealSize(entries[0].size) ? String(entries[0].size).trim() : '';
                        if (!previewColor && !previewSize) return null;
                        return (
                          <div className="flex items-baseline justify-start min-w-0" style={{ gap: '1.1mm' }}>
                            {previewColor ? (
                              <span
                                className="font-semibold text-black truncate min-w-0"
                                style={{ fontSize: '9.1pt', lineHeight: 1.05 }}
                              >
                                {previewColor}
                              </span>
                            ) : (
                              <span
                                className="font-semibold text-black shrink-0 whitespace-nowrap"
                                style={{ fontSize: '9.1pt', lineHeight: 1.05 }}
                              >
                                Size
                              </span>
                            )}
                            {previewSize && (
                              <>
                                <span
                                  className="font-normal text-black shrink-0"
                                  style={{ fontSize: '9.1pt', lineHeight: 1.05 }}
                                >
                                  |
                                </span>
                                <span
                                  className="font-extrabold text-black shrink-0 whitespace-nowrap"
                                  style={{ fontSize: '9.1pt', lineHeight: 1.05 }}
                                >
                                  {previewSize}
                                </span>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="w-full h-0 shrink-0" style={{ borderTop: '0.63pt solid #000000' }} />
                    <div className="flex flex-col min-w-0" style={{ gap: '0.6mm' }}>
                      <div
                        className="font-mono font-semibold text-black truncate"
                        style={{ fontSize: '8.7pt', lineHeight: 1.05, letterSpacing: '0.25px' }}
                      >
                        {entries[0].sku}
                      </div>
                      <div
                        className="font-extrabold text-black truncate tabular-nums"
                        style={{ fontSize: '12.8pt', lineHeight: 1, letterSpacing: '-0.02em' }}
                      >
                        {entries[0].price
                          ? entries[0].price.toString().startsWith('Rp')
                            ? entries[0].price
                            : `Rp ${entries[0].price}`
                          : '-'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer & Action Buttons */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
          >
            Tutup
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={totalLabels === 0 || isGenerating}
            className="px-6 py-2.5 text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak {totalLabels} Stiker Thermal (50x20 mm)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
