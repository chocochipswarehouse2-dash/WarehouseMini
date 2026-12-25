import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Printer,
  Settings,
  Square,
  X,
} from 'lucide-react';
import {
  BatchBarcodePrintItem,
  formatLabelPriceDisplay,
  getOutletDisplayName,
} from '../../utils/csvToolsUtils';
import {
  DEFAULT_THERMAL_BARCODE_CONFIG,
  THERMAL_CONFIG_UPDATED_EVENT,
  ThermalBarcodeConfig,
  ThermalPrintItem,
  executeDirectInPageThermalPrint,
  loadThermalBarcodeConfig,
  saveThermalBarcodeConfig,
} from '../../utils/thermalBarcodeEngine';
import { SingleThermalLabel } from './SingleThermalLabel';
import { ThermalLabelSettingsPanel } from './ThermalLabelSettingsPanel';

interface BatchBarcodePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  itemsByOutlet: Map<string, BatchBarcodePrintItem[]>;
  initialSelectedOutlets: string[];
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const BatchBarcodePrintModal: React.FC<BatchBarcodePrintModalProps> = ({
  isOpen,
  onClose,
  title,
  itemsByOutlet,
  initialSelectedOutlets,
  onNotify,
}) => {
  const [includeDividers, setIncludeDividers] = useState<boolean>(true);
  const [showSetup, setShowSetup] = useState<boolean>(false);
  const [selectedOutlets, setSelectedOutlets] = useState<Set<string>>(new Set());
  const [isPrinting, setIsPrinting] = useState<boolean>(false);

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

  useEffect(() => {
    if (isOpen) {
      setSelectedOutlets(new Set(initialSelectedOutlets));
    }
  }, [isOpen, initialSelectedOutlets]);

  const allOutlets = useMemo(() => Array.from(itemsByOutlet.keys()), [itemsByOutlet]);

  const expandedSummary = useMemo(() => {
    let totalStickers = 0;
    let totalUniqueSkus = 0;
    const flatItems: ThermalPrintItem[] = [];
    const previewList: Array<
      | { type: 'divider'; outlet: string; totalPcs: number; totalSkus: number }
      | { type: 'label'; outlet: string; item: BatchBarcodePrintItem }
    > = [];

    selectedOutlets.forEach((outlet) => {
      const list = itemsByOutlet.get(outlet) || [];
      const activeItems = list.filter((it) => Math.max(0, Math.floor(it.qty || 0)) > 0);
      if (activeItems.length === 0) return;

      const outletPcs = activeItems.reduce((sum, it) => sum + Math.max(0, Math.floor(it.qty || 0)), 0);
      const outletSkus = activeItems.length;

      if (includeDividers) {
        totalStickers += 1;
        flatItems.push({
          isDivider: true,
          outletName: outlet,
          outletCode: outlet,
          totalQty: outletPcs,
          totalSku: outletSkus,
        });
        if (previewList.length < 32) {
          previewList.push({
            type: 'divider',
            outlet,
            totalPcs: outletPcs,
            totalSkus: outletSkus,
          });
        }
      }

      activeItems.forEach((it) => {
        const q = Math.max(0, Math.floor(it.qty || 0));
        totalUniqueSkus += 1;
        totalStickers += q;
        for (let k = 0; k < q; k++) {
          flatItems.push({
            sku: it.sku,
            name: it.name,
            size: it.variant,
            price: it.price,
          });
          if (previewList.length < 32) {
            previewList.push({ type: 'label', outlet, item: it });
          }
        }
      });
    });

    return { totalStickers, totalUniqueSkus, flatItems, previewList };
  }, [itemsByOutlet, selectedOutlets, includeDividers]);

  if (!isOpen) return null;

  const handlePrint = async () => {
    if (expandedSummary.totalStickers === 0) {
      onNotify?.('Tidak ada stiker untuk dicetak.', 'warning');
      return;
    }
    setIsPrinting(true);
    try {
      const pages: Array<Array<ThermalPrintItem | null>> = [];
      if (config.lineMode === '1') {
        expandedSummary.flatItems.forEach((item) => pages.push([item]));
      } else {
        for (let i = 0; i < expandedSummary.flatItems.length; i += 2) {
          pages.push([expandedSummary.flatItems[i], expandedSummary.flatItems[i + 1] || null]);
        }
      }

      await executeDirectInPageThermalPrint(pages, config);
      onNotify?.(
        `Menyiapkan cetak ${expandedSummary.totalStickers} stiker (${
          config.lineMode === '2' ? '104×20mm Twin' : '50×20mm'
        })...`,
        'success'
      );
    } catch (err: any) {
      onNotify?.(err?.message || 'Gagal menyiapkan cetakan barcode.', 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Engine Cetak Thermal Terpadu 50×20mm (1 Line) / 104×20mm (Twin) &bull; Mode:{' '}
              <b>{config.codeType === 'qrcode' ? 'QR Code 2D' : 'Barcode 1D'}</b> &bull;{' '}
              <b>{formatLabelPriceDisplay(525000, config as any)}</b>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                showSetup
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-700 dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{showSetup ? 'Tutup Pengaturan' : 'Atur Layout & Font'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {showSetup && (
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <ThermalLabelSettingsPanel
                config={config}
                setConfig={handleSetConfig}
                onReset={() => {
                  handleSetConfig(DEFAULT_THERMAL_BARCODE_CONFIG);
                  onNotify?.('Pengaturan label thermal dikembalikan ke standar default.', 'info');
                }}
                isCompact={true}
              />
            </div>
          )}

          {/* Quick Options */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Jenis Simbol Kode</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleSetConfig({ ...config, codeType: 'barcode' })}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    config.codeType === 'barcode'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Barcode 1D
                </button>
                <button
                  type="button"
                  onClick={() => handleSetConfig({ ...config, codeType: 'qrcode' })}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    config.codeType === 'qrcode'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  QR Code 2D
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Ukuran Kertas Thermal</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleSetConfig({ ...config, lineMode: '1' })}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    config.lineMode === '1'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  50×20mm (1 Line)
                </button>
                <button
                  type="button"
                  onClick={() => handleSetConfig({ ...config, lineMode: '2' })}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    config.lineMode === '2'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  104×20mm (Twin)
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Pembatas Toko / Outlet</div>
              <label className="flex items-center gap-2 text-xs cursor-pointer mt-2">
                <input
                  type="checkbox"
                  checked={includeDividers}
                  onChange={(e) => setIncludeDividers(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                <span className="text-slate-700 dark:text-slate-200 font-medium">
                  Sisipkan Stiker Pembatas Nama Toko
                </span>
              </label>
            </div>
          </div>

          {/* Outlet Selection */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Outlet / Saluran Dicetak ({selectedOutlets.size}/{allOutlets.length})
              </span>
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedOutlets(new Set(allOutlets))}
                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOutlets(new Set())}
                  className="text-rose-600 font-semibold hover:underline cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-36 overflow-y-auto pr-1">
              {allOutlets.map((o) => {
                const active = selectedOutlets.has(o);
                const pcs = (itemsByOutlet.get(o) || []).reduce((s, it) => s + (it.qty || 0), 0);
                return (
                  <button
                    key={o}
                    type="button"
                    onClick={() => {
                      setSelectedOutlets((prev) => {
                        const next = new Set(prev);
                        if (active) next.delete(o);
                        else next.add(o);
                        return next;
                      });
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-left text-xs flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-700 text-slate-900 dark:text-white'
                        : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate font-semibold">
                      {active ? (
                        <CheckSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate" title={getOutletDisplayName(o).title}>
                        {o}
                      </span>
                      {o.startsWith('B-') && (
                        <span className="text-[8px] font-extrabold px-1 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                          BAZAR
                        </span>
                      )}
                      {['MAP', 'WH', 'QC', 'GA', 'LOG', 'GUDANG_RETUR'].includes(o) && (
                        <span className="text-[8px] font-extrabold px-1 rounded bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 shrink-0">
                          GUDANG
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[10px] font-bold shrink-0">
                      {pcs.toLocaleString('id-ID')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Preview Using Unified SingleThermalLabel */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Pratinjau Stiker 50×20mm (32 Stiker Pertama)
              </span>
              <span className="text-slate-500">
                Total Siap Cetak:{' '}
                <b className="text-indigo-600 dark:text-indigo-400">
                  {expandedSummary.totalStickers.toLocaleString('id-ID')}
                </b>{' '}
                stiker ({expandedSummary.totalUniqueSkus} SKU)
              </span>
            </div>

            <div className="flex flex-wrap gap-3 max-h-60 overflow-y-auto p-3 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
              {expandedSummary.previewList.map((entry, idx) =>
                entry.type === 'divider' ? (
                  <div
                    key={`div-${idx}`}
                    className="w-[50mm] h-[20mm] px-2 py-1 rounded-xs bg-black text-white text-center flex flex-col justify-center items-center shadow-xs shrink-0"
                    title={entry.outlet}
                  >
                    <div className="text-[6.5px] font-extrabold tracking-widest border-b border-dashed border-white/80 w-full pb-0.5 mb-1">
                      ★ PEMBATAS OUTLET ★
                    </div>
                    <div
                      className={`font-black leading-tight truncate max-w-full ${
                        entry.outlet.length > 24
                          ? 'text-[9.5px]'
                          : entry.outlet.length > 18
                          ? 'text-[10.5px]'
                          : 'text-xs'
                      }`}
                    >
                      {entry.outlet}
                    </div>
                    <div className="text-[8.5px] font-bold text-slate-200 mt-0.5">
                      TOTAL: {entry.totalPcs} PCS &bull; {entry.totalSkus} SKU
                    </div>
                  </div>
                ) : (
                  <SingleThermalLabel
                    key={`lbl-${idx}`}
                    item={{
                      sku: entry.item.sku,
                      name: entry.item.name,
                      size: entry.item.variant,
                      price: entry.item.price,
                    }}
                    config={config}
                    zoom={1}
                    isPreview={true}
                  />
                )
              )}
              {expandedSummary.previewList.length === 0 && (
                <div className="w-full py-8 text-center text-xs text-slate-400">
                  Tidak ada stiker untuk ditampilkan. Pilih minimal 1 outlet dengan kuota &gt; 0.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Total: <b>{expandedSummary.totalStickers.toLocaleString('id-ID')}</b> stiker
            {config.lineMode === '2' && (
              <span className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold ml-2">
                (Twin 104×20mm: ~{Math.ceil(expandedSummary.totalStickers / 2)} baris)
              </span>
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={isPrinting || expandedSummary.totalStickers === 0}
              onClick={handlePrint}
              className="px-5 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2 disabled:opacity-50 shadow-xs transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isPrinting ? 'Menyiapkan...' : 'Cetak Sekarang'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
