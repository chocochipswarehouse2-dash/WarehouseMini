import React from 'react';
import {
  Compass,
  QrCode,
  RotateCcw,
  Settings,
  Tag,
  Type,
} from 'lucide-react';
import { formatLabelPriceDisplay } from '../../utils/csvToolsUtils';
import {
  ThermalBarcodeConfig,
  getQrBoxSizeMm,
  getThermalFontFamilyCss,
} from '../../utils/thermalBarcodeEngine';

interface ThermalLabelSettingsPanelProps {
  config: ThermalBarcodeConfig;
  setConfig: (next: ThermalBarcodeConfig) => void;
  onReset?: () => void;
  isCompact?: boolean;
}

export const ThermalLabelSettingsPanel: React.FC<ThermalLabelSettingsPanelProps> = ({
  config,
  setConfig,
  onReset,
  isCompact = false,
}) => {
  const fontFamilies = [
    { id: 'sans-serif', name: 'Plus Jakarta Sans (Default)', sample: 'Bersih & Tajam' },
    { id: 'Inter', name: 'Inter (Modern)', sample: 'Keterbacaan Tinggi' },
    { id: 'Roboto', name: 'Roboto / Arial (Industri)', sample: 'Kompak & Rapi' },
    { id: 'monospace', name: 'JetBrains Mono (Kasir)', sample: 'CF26LTN95BUC' },
    { id: 'Courier New', name: 'Courier New (Klasik)', sample: 'Lebar Tetap' },
  ];

  const priceFormats: Array<{ type: ThermalBarcodeConfig['pricePrefixType']; label: string; desc: string }> = [
    { type: 'none', label: '350.000', desc: 'Angka Saja' },
    { type: 'Rp', label: 'Rp 350.000', desc: 'Prefix Rp' },
    { type: 'IDR', label: 'IDR 350.000', desc: 'Prefix IDR' },
    { type: 'custom', label: 'Custom...', desc: 'Prefix/Suffix' },
  ];

  const update = (patch: Partial<ThermalBarcodeConfig>) => {
    setConfig({ ...config, ...patch });
  };

  return (
    <div className="flex flex-col gap-4 text-xs">
      {!isCompact && (
        <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Konfigurasi Ukuran Huruf, Font &amp; Format Label 50×20 mm</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Pengaturan ini berlaku global untuk Cetak Label Barcode, CSV Barcode, dan CSV Distribusi.
            </p>
          </div>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Standar</span>
            </button>
          )}
        </div>
      )}

      {isCompact && (
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-indigo-600" />
            <span>Pengaturan Label Thermal Global (50×20 mm)</span>
          </span>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="text-[11px] font-bold text-slate-500 hover:text-indigo-600 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      )}

      {/* 1. Format Roll & Simbol Kode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
            1. Format Roll Thermal Kertas
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => update({ lineMode: '1' })}
              className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                config.lineMode === '1'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="text-xs">1 Line (Single)</div>
              <div className="text-[10px] font-normal opacity-80 mt-0.5">50×20mm</div>
            </button>
            <button
              type="button"
              onClick={() => update({ lineMode: '2' })}
              className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                config.lineMode === '2'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="text-xs">2 Line (Twin)</div>
              <div className="text-[10px] font-normal opacity-80 mt-0.5">104×20mm</div>
            </button>
          </div>
          {config.lineMode === '2' && (
            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
              <span className="text-slate-600 dark:text-slate-400 font-semibold">Jarak Tengah Twin (mm):</span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={config.twoLineGapMm ?? 3}
                onChange={(e) => update({ twoLineGapMm: Math.max(0, Number(e.target.value) || 0) })}
                className="w-16 px-2 py-1 text-center font-mono font-bold rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          )}
        </div>

        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
            2. Tipe Simbol Kode
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => update({ codeType: 'barcode' })}
              className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer flex flex-col items-center ${
                config.codeType === 'barcode'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="text-xs flex items-center gap-1">
                <Tag className="w-3.5 h-3.5" />
                <span>Barcode 1D</span>
              </div>
              <div className="text-[10px] font-normal opacity-80 mt-0.5">Code 128</div>
            </button>
            <button
              type="button"
              onClick={() => update({ codeType: 'qrcode' })}
              className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer flex flex-col items-center ${
                config.codeType === 'qrcode'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="text-xs flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5" />
                <span>QR Code 2D</span>
              </div>
              <div className="text-[10px] font-normal opacity-80 mt-0.5">
                Kotak{' '}
                {getQrBoxSizeMm(
                  config.qrSize,
                  config.labelWidthMm,
                  config.labelHeightMm,
                  config.printOrientation === 'portrait'
                ).toFixed(1)}{' '}
                mm ({config.qrSize || 46}px)
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Orientasi, Rotasi & Geser Posisi X/Y */}
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Orientasi, Rotasi &amp; Geser Posisi Thermal</span>
          </label>
          <span className="text-[10px] px-2.5 py-0.5 rounded-full font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
            {config.printOrientation === 'portrait' ? 'Potret' : 'Lanskap'} &bull; {config.printRotation || 0}°
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Arah Halaman:</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => update({ printOrientation: 'landscape' })}
                className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                  (config.printOrientation || 'landscape') === 'landscape'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="text-xs">Lanskap</div>
                <div className="text-[10px] font-normal opacity-80 mt-0.5">50 × 20 mm</div>
              </button>
              <button
                type="button"
                onClick={() => update({ printOrientation: 'portrait' })}
                className={`p-2 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                  config.printOrientation === 'portrait'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="text-xs">Potret</div>
                <div className="text-[10px] font-normal opacity-80 mt-0.5">20 × 50 mm</div>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
              Rotasi Cetak (Jika Miring/Terbalik):
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { deg: 0, sub: 'Normal' },
                { deg: 90, sub: 'Kanan' },
                { deg: 180, sub: 'Balik' },
                { deg: 270, sub: 'Kiri' },
              ].map((r) => (
                <button
                  key={r.deg}
                  type="button"
                  onClick={() => update({ printRotation: r.deg })}
                  className={`py-2 px-1 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                    (Number(config.printRotation) || 0) === r.deg
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-[11px] font-extrabold">{r.deg}°</div>
                  <div className="text-[9px] font-normal opacity-80">{r.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Geser Posisi Horizontal & Vertikal */}
          <div className="flex flex-col gap-2 col-span-1 sm:col-span-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
              <span>Geser Posisi Cetak (Kalibrasi Center Stiker Fisik):</span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400 font-extrabold text-[10px]">
                X: {(config.offsetX || 0) > 0 ? `+${config.offsetX}` : config.offsetX || 0} mm &bull; Y:{' '}
                {(config.offsetY || 0) > 0 ? `+${config.offsetY}` : config.offsetY || 0} mm
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-1">
                  Geser Kiri / Kanan (Horizontal):
                </span>
                <div className="flex items-center gap-1">
                  {[-2, -1, 0, 1, 2, 3].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => update({ offsetX: val })}
                      className={`flex-1 py-1 rounded-lg text-[10px] font-bold font-mono border transition-all cursor-pointer ${
                        (Number(config.offsetX) || 0) === val
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {val === 0 ? '0' : val > 0 ? `+${val}` : val}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-1">
                  Geser Atas / Bawah (Vertikal):
                </span>
                <div className="flex items-center gap-1">
                  {[-2, -1, 0, 1, 2].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => update({ offsetY: val })}
                      className={`flex-1 py-1 rounded-lg text-[10px] font-bold font-mono border transition-all cursor-pointer ${
                        (Number(config.offsetY) || 0) === val
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {val === 0 ? '0' : val > 0 ? `+${val}` : val}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Pilihan Jenis Font */}
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2">
        <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Pilihan Jenis Font</span>
          </span>
          <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
            {config.fontFamily || 'sans-serif'}
          </span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {fontFamilies.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => update({ fontFamily: f.id })}
              className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                (config.fontFamily || 'sans-serif') === f.id
                  ? 'bg-indigo-50 border-indigo-500 dark:bg-indigo-950/40 dark:border-indigo-500 text-indigo-900 dark:text-white font-bold'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <div className="text-[11px] truncate">{f.name}</div>
              <div
                className="text-[10px] text-slate-400 truncate mt-0.5"
                style={{ fontFamily: getThermalFontFamilyCss(f.id) }}
              >
                {f.sample}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Ukuran Huruf & Styling Per Elemen */}
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-3">
        <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
          Ukuran Huruf &amp; Penataan Teks (Bold / Italic)
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Nama Produk */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showProductName !== false}
                  onChange={(e) => update({ showProductName: e.target.checked })}
                  className="rounded text-indigo-600 cursor-pointer"
                />
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Nama Produk</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Tebal (Bold)"
                  onClick={() => update({ productNameBold: !config.productNameBold })}
                  className={`w-6 h-6 rounded-md text-[11px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                    config.productNameBold
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  title="Miring (Italic)"
                  onClick={() => update({ productNameItalic: !config.productNameItalic })}
                  className={`w-6 h-6 rounded-md text-[11px] italic font-bold flex items-center justify-center border transition-all cursor-pointer ${
                    config.productNameItalic
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  I
                </button>
                <button
                  type="button"
                  title="Huruf Besar Semua (UPPERCASE)"
                  onClick={() =>
                    update({
                      productNameCase: config.productNameCase === 'uppercase' ? 'normal' : 'uppercase',
                    })
                  }
                  className={`px-1.5 h-6 rounded-md text-[9px] font-extrabold flex items-center justify-center border transition-all cursor-pointer ${
                    config.productNameCase === 'uppercase'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  AA
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="5.5"
                max="11"
                step="0.5"
                value={config.productNameSize || 7.5}
                onChange={(e) => update({ productNameSize: parseFloat(e.target.value) })}
                className="flex-1 accent-indigo-600"
              />
              <div className="flex items-center gap-1 shrink-0 font-mono text-[11px] font-extrabold bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md">
                <span>{config.productNameSize || 7.5}</span>
                <span className="text-[9px] font-normal text-slate-400">pt</span>
              </div>
            </div>
          </div>

          {/* Size / Varian */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showVariantSize !== false}
                  onChange={(e) => update({ showVariantSize: e.target.checked })}
                  className="rounded text-indigo-600 cursor-pointer"
                />
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Size / Varian (QR)</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Tebal (Bold)"
                  onClick={() => update({ variantBold: !config.variantBold })}
                  className={`w-6 h-6 rounded-md text-[11px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                    config.variantBold
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  title="Miring (Italic)"
                  onClick={() => update({ variantItalic: !config.variantItalic })}
                  className={`w-6 h-6 rounded-md text-[11px] italic font-bold flex items-center justify-center border transition-all cursor-pointer ${
                    config.variantItalic
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  I
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="5.0"
                max="10"
                step="0.5"
                value={config.variantSize || 7.0}
                onChange={(e) => update({ variantSize: parseFloat(e.target.value) })}
                className="flex-1 accent-indigo-600"
              />
              <div className="flex items-center gap-1 shrink-0 font-mono text-[11px] font-extrabold bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md">
                <span>{config.variantSize || 7.0}</span>
                <span className="text-[9px] font-normal text-slate-400">pt</span>
              </div>
            </div>
          </div>

          {/* SKU Code */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showSku !== false}
                  onChange={(e) => update({ showSku: e.target.checked })}
                  className="rounded text-indigo-600 cursor-pointer"
                />
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">SKU Code</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Tebal (Bold)"
                  onClick={() => update({ skuBold: !config.skuBold })}
                  className={`w-6 h-6 rounded-md text-[11px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                    config.skuBold
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  title="Miring (Italic)"
                  onClick={() => update({ skuItalic: !config.skuItalic })}
                  className={`w-6 h-6 rounded-md text-[11px] italic font-bold flex items-center justify-center border transition-all cursor-pointer ${
                    config.skuItalic
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  I
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="5.0"
                max="10"
                step="0.5"
                value={config.skuSize || 7.5}
                onChange={(e) => update({ skuSize: parseFloat(e.target.value) })}
                className="flex-1 accent-indigo-600"
              />
              <div className="flex items-center gap-1 shrink-0 font-mono text-[11px] font-extrabold bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md">
                <span>{config.skuSize || 7.5}</span>
                <span className="text-[9px] font-normal text-slate-400">pt</span>
              </div>
            </div>
          </div>

          {/* Harga */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showPrice !== false}
                  onChange={(e) => update({ showPrice: e.target.checked })}
                  className="rounded text-indigo-600 cursor-pointer"
                />
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Tampilkan Harga</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Tebal (Bold)"
                  onClick={() => update({ priceBold: !config.priceBold })}
                  className={`w-6 h-6 rounded-md text-[11px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                    config.priceBold
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  title="Miring (Italic)"
                  onClick={() => update({ priceItalic: !config.priceItalic })}
                  className={`w-6 h-6 rounded-md text-[11px] italic font-bold flex items-center justify-center border transition-all cursor-pointer ${
                    config.priceItalic
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-500 border-slate-200 dark:border-slate-600'
                  }`}
                >
                  I
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="6.5"
                max="14"
                step="0.5"
                value={config.priceSize || 9.5}
                onChange={(e) => update({ priceSize: parseFloat(e.target.value) })}
                className="flex-1 accent-indigo-600"
              />
              <div className="flex items-center gap-1 shrink-0 font-mono text-[11px] font-extrabold bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md">
                <span>{config.priceSize || 9.5}</span>
                <span className="text-[9px] font-normal text-slate-400">pt</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Format Tampilan Harga */}
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2.5">
        <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center justify-between">
          <span>Format Tampilan Harga</span>
          <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
            {formatLabelPriceDisplay(350000, config as any)}
          </span>
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {priceFormats.map((pf) => (
            <button
              key={pf.type}
              type="button"
              onClick={() => update({ pricePrefixType: pf.type })}
              className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                config.pricePrefixType === pf.type
                  ? 'bg-indigo-600 text-white border-indigo-600 font-extrabold shadow-xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="text-xs font-bold">{pf.label}</div>
              <div className="text-[10px] opacity-80 mt-0.5">{pf.desc}</div>
            </button>
          ))}
        </div>

        {config.pricePrefixType === 'custom' && (
          <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Prefix Harga (Depan)</label>
              <input
                type="text"
                placeholder="Contoh: RP. atau IDR / "
                value={config.priceCustomPrefix || ''}
                onChange={(e) => update({ priceCustomPrefix: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 text-xs font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Suffix Harga (Belakang)</label>
              <input
                type="text"
                placeholder="Contoh: ,- atau (NETT)"
                value={config.priceCustomSuffix || ''}
                onChange={(e) => update({ priceCustomSuffix: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 text-xs font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* 5. Ukuran Simbol Barcode / QR */}
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2.5">
        <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
          Ukuran Simbol {config.codeType === 'qrcode' ? 'QR Code 2D' : 'Barcode 1D'}
        </label>

        {config.codeType === 'qrcode' ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-400">
              <span>Ukuran Kotak QR (Fisik mm / Pixel):</span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400 font-extrabold">
                {getQrBoxSizeMm(
                  config.qrSize,
                  config.labelWidthMm,
                  config.labelHeightMm,
                  config.printOrientation === 'portrait'
                ).toFixed(1)}{' '}
                mm ({config.qrSize || 46} px)
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="range"
                min="34"
                max="54"
                step="2"
                value={config.qrSize || 46}
                onChange={(e) => update({ qrSize: parseInt(e.target.value, 10) })}
                className="flex-1 min-w-[140px] accent-indigo-600"
              />
              <div className="flex gap-1">
                {[38, 42, 46, 50, 54].map((sz) => {
                  const mmVal = getQrBoxSizeMm(
                    sz,
                    config.labelWidthMm,
                    config.labelHeightMm,
                    config.printOrientation === 'portrait'
                  );
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => update({ qrSize: sz })}
                      title={`${sz}px (${mmVal.toFixed(1)} mm)`}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                        (config.qrSize || 46) === sz
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {mmVal.toFixed(1)}mm
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-400">
                <span>Tinggi Barcode:</span>
                <span className="font-mono text-indigo-600 dark:text-indigo-400 font-extrabold">
                  {config.barcodeHeight || 22} px
                </span>
              </div>
              <input
                type="range"
                min="16"
                max="32"
                step="1"
                value={config.barcodeHeight || 22}
                onChange={(e) => update({ barcodeHeight: parseInt(e.target.value, 10) })}
                className="accent-indigo-600"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-400">
                <span>Ketebalan Garis (Width):</span>
                <span className="font-mono text-indigo-600 dark:text-indigo-400 font-extrabold">
                  {config.barcodeWidth || 1.2}x
                </span>
              </div>
              <div className="flex gap-2">
                {[1.0, 1.2, 1.4].map((bw) => (
                  <button
                    key={bw}
                    type="button"
                    onClick={() => update({ barcodeWidth: bw })}
                    className={`flex-1 py-1 rounded-lg text-[10px] font-mono font-bold border cursor-pointer ${
                      (config.barcodeWidth || 1.2) === bw
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {bw}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 6. Teks Tambahan / Tag Kustom */}
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
            Teks Tambahan / Tag Kustom (Opsional)
          </span>
          {config.customText && (
            <button
              type="button"
              onClick={() => update({ customText: '' })}
              className="text-[10px] text-rose-600 dark:text-rose-400 hover:underline font-bold cursor-pointer"
            >
              Hapus Teks
            </button>
          )}
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            placeholder="Misal: SALE atau NEW323..."
            value={config.customText || ''}
            onChange={(e) => update({ customText: e.target.value.toUpperCase() })}
            className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-bold uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex items-center gap-1 flex-wrap">
            {['SALE', 'NEW323', 'PROMO', 'BEST SELLER'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => update({ customText: preset })}
                className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all border cursor-pointer ${
                  config.customText === preset
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tips Printer Thermal */}
      <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl text-[11px] text-amber-950 dark:text-amber-100">
        <div className="font-bold mb-1">Tips Pengaturan Printer Thermal di Chrome:</div>
        <ul className="list-disc list-inside space-y-0.5 text-amber-900/90 dark:text-amber-200/90">
          <li>Pilih Paper Size sesuai driver printer thermal (50×20mm atau Roll Paper).</li>
          <li>Atur <b>Margins: None</b> dan matikan <b>Headers and footers</b>.</li>
          <li>Bila posisi stiker sedikit bergeser, sesuaikan tombol <b>Geser Posisi (X / Y)</b> di atas.</li>
        </ul>
      </div>
    </div>
  );
};
