import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {
  formatLabelPriceDisplay,
  parseLabelNameAndVariant,
} from './csvToolsUtils';

export interface ThermalBarcodeConfig {
  lineMode: '1' | '2';
  labelWidthMm: number;
  labelHeightMm: number;
  twoLineGapMm: number;
  printPaddingMm: number;

  fontFamily: string;

  codeType: 'barcode' | 'qrcode';
  barcodeFormat: string;
  barcodeHeight: number;
  barcodeWidth: number;
  qrSize: number;

  showProductName: boolean;
  productNameSize: number;
  productNameBold: boolean;
  productNameItalic: boolean;
  productNameCase: 'normal' | 'uppercase';

  showVariantSize: boolean;
  variantSize: number;
  variantBold: boolean;
  variantItalic: boolean;

  showSku: boolean;
  skuSize: number;
  skuBold: boolean;
  skuItalic: boolean;
  skuPrefix: string;

  showPrice: boolean;
  priceSize: number;
  priceBold: boolean;
  priceItalic: boolean;
  pricePrefixType: 'Rp' | 'none' | 'IDR' | 'custom';
  priceCustomPrefix: string;
  priceCustomSuffix: string;
  priceThousandSeparator: '.' | ',' | 'none';
  customText: string;

  printOrientation: 'landscape' | 'portrait';
  printRotation: number;
  offsetX: number;
  offsetY: number;
}

export interface ThermalPrintItem {
  isDivider?: boolean;
  outletName?: string;
  outletCode?: string;
  dividerSubtitle?: string;
  totalQty?: number;
  totalSku?: number;
  date?: string;
  sku?: string;
  barcode?: string;
  name?: string;
  size?: string;
  price?: string | number;
}

export const THERMAL_CONFIG_STORAGE_KEY = 'CHO_BARCODE_CONFIG_50x20_GLOBAL';
export const THERMAL_CONFIG_UPDATED_EVENT = 'wms_thermal_barcode_config_updated';

export const DEFAULT_THERMAL_BARCODE_CONFIG: ThermalBarcodeConfig = {
  lineMode: '1',
  labelWidthMm: 50,
  labelHeightMm: 20,
  twoLineGapMm: 3,
  printPaddingMm: 1.0,

  fontFamily: 'sans-serif',

  codeType: 'barcode',
  barcodeFormat: 'CODE128',
  barcodeHeight: 22,
  barcodeWidth: 1.2,
  qrSize: 46,

  showProductName: true,
  productNameSize: 7.5,
  productNameBold: true,
  productNameItalic: false,
  productNameCase: 'normal',

  showVariantSize: true,
  variantSize: 7.0,
  variantBold: false,
  variantItalic: false,

  showSku: true,
  skuSize: 7.5,
  skuBold: true,
  skuItalic: false,
  skuPrefix: '',

  showPrice: true,
  priceSize: 9.5,
  priceBold: true,
  priceItalic: false,
  pricePrefixType: 'Rp',
  priceCustomPrefix: '',
  priceCustomSuffix: '',
  priceThousandSeparator: '.',
  customText: '',

  printOrientation: 'landscape',
  printRotation: 0,
  offsetX: 0,
  offsetY: 0,
};

function sanitizeLoadedConfig(raw: Partial<ThermalBarcodeConfig> | null | undefined): ThermalBarcodeConfig {
  const merged: ThermalBarcodeConfig = {
    ...DEFAULT_THERMAL_BARCODE_CONFIG,
    ...(raw || {}),
  };
  if (merged.lineMode !== '2') merged.lineMode = '1';
  if (merged.codeType !== 'qrcode') merged.codeType = 'barcode';
  if (merged.printOrientation !== 'portrait') merged.printOrientation = 'landscape';
  if (merged.productNameCase !== 'uppercase') merged.productNameCase = 'normal';

  const pName = Number(merged.productNameSize);
  merged.productNameSize = Number.isFinite(pName) ? Math.min(Math.max(pName, 5.5), 11) : 7.5;

  const pVar = Number(merged.variantSize);
  merged.variantSize = Number.isFinite(pVar) ? Math.min(Math.max(pVar, 5.0), 10) : 7.0;

  const pSku = Number(merged.skuSize);
  merged.skuSize = Number.isFinite(pSku) ? Math.min(Math.max(pSku, 5.0), 10) : 7.5;

  const pPrice = Number(merged.priceSize);
  merged.priceSize = Number.isFinite(pPrice) ? Math.min(Math.max(pPrice, 6.5), 14) : 9.5;

  const qrPx = Number(merged.qrSize);
  merged.qrSize = Number.isFinite(qrPx) ? Math.min(Math.max(qrPx, 32), 54) : 46;

  const bH = Number(merged.barcodeHeight);
  merged.barcodeHeight = Number.isFinite(bH) ? Math.min(Math.max(bH, 16), 32) : 22;

  const bW = Number(merged.barcodeWidth);
  merged.barcodeWidth = Number.isFinite(bW) ? Math.min(Math.max(bW, 0.9), 2.0) : 1.2;

  merged.labelWidthMm = Number(merged.labelWidthMm) || 50;
  merged.labelHeightMm = Number(merged.labelHeightMm) || 20;
  merged.twoLineGapMm = Number.isFinite(Number(merged.twoLineGapMm)) ? Number(merged.twoLineGapMm) : 3;
  merged.printPaddingMm = Number.isFinite(Number(merged.printPaddingMm)) ? Number(merged.printPaddingMm) : 1.0;
  merged.printRotation = Number(merged.printRotation) || 0;
  merged.offsetX = Number(merged.offsetX) || 0;
  merged.offsetY = Number(merged.offsetY) || 0;

  return merged;
}

export function loadThermalBarcodeConfig(): ThermalBarcodeConfig {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_THERMAL_BARCODE_CONFIG;
    const savedGlobal = localStorage.getItem(THERMAL_CONFIG_STORAGE_KEY);
    if (savedGlobal) {
      return sanitizeLoadedConfig(JSON.parse(savedGlobal));
    }
    const legacyV3 = localStorage.getItem('CHO_BARCODE_CONFIG_50x20_V3');
    if (legacyV3) {
      return sanitizeLoadedConfig(JSON.parse(legacyV3));
    }
    const legacyTools = localStorage.getItem('CHO_BARCODE_CONFIG_50x20');
    if (legacyTools) {
      return sanitizeLoadedConfig(JSON.parse(legacyTools));
    }
  } catch {
    // ignore corrupted storage
  }
  return DEFAULT_THERMAL_BARCODE_CONFIG;
}

export function saveThermalBarcodeConfig(config: ThermalBarcodeConfig, emitEvent = true): ThermalBarcodeConfig {
  const clean = sanitizeLoadedConfig(config);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THERMAL_CONFIG_STORAGE_KEY, JSON.stringify(clean));
    }
    if (emitEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(THERMAL_CONFIG_UPDATED_EVENT, { detail: clean }));
    }
  } catch {
    // ignore storage quota
  }
  return clean;
}

export function getThermalFontFamilyCss(family?: string): string {
  if (family === 'monospace') return '"JetBrains Mono", monospace';
  if (family === 'Courier New') return '"Courier New", Courier, monospace';
  if (family === 'Inter') return '"Inter", "Plus Jakarta Sans", system-ui, sans-serif';
  if (family === 'Roboto') return '"Roboto", Arial, system-ui, sans-serif';
  if (family === 'Arial') return 'Arial, "Helvetica Neue", Helvetica, sans-serif';
  return '"Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getThermalTransformCss(config: ThermalBarcodeConfig, zoom = 1): string {
  const effectiveRot = Number(config.printRotation) || 0;
  const offsetX = Number(config.offsetX) || 0;
  const offsetY = Number(config.offsetY) || 0;
  const parts: string[] = [];
  if (effectiveRot) parts.push(`rotate(${effectiveRot}deg)`);
  if (offsetX || offsetY) parts.push(`translate(${offsetX * zoom}mm, ${offsetY * zoom}mm)`);
  return parts.join(' ');
}

/**
 * Auto-scales the 1D barcode product name font size so long UPPERCASE/bold
 * names fit within the thermal sticker width without truncating the size token.
 */
export function getAutoBarcodeNameFontPt(
  text: string,
  basePt = 7.5,
  isUppercase = false,
  isBold = true,
  cellWidthMm = 50
): number {
  const cappedBase = Math.min(Number(basePt) || 7.5, 7.6);
  const len = String(text || '').trim().length;
  if (len <= 0) return cappedBase;
  const innerWidthMm = Math.max(18, (Number(cellWidthMm) || 50) - 2.8);
  const availPt = innerWidthMm * 2.83465 * 0.94;
  const charFactor = (isUppercase ? 0.62 : 0.52) * (isBold ? 1.04 : 1.0);
  const fitPt = Math.floor((availPt / (len * charFactor)) * 10) / 10;
  return Math.max(4.8, Math.min(cappedBase, fitPt));
}

/**
 * Maps the configured QR pixel setting (32-54px) to a crisp physical millimeter
 * square size (12.0-15.6mm) so QR, hairline divider, and text align 1:1 in preview & print.
 */
export function getQrBoxSizeMm(
  qrSizePx = 46,
  cellWidthMm = 50,
  cellHeightMm = 20,
  isPortrait = false
): number {
  const qrPx = Math.min(Math.max(Number(qrSizePx) || 46, 32), 54);
  const rawMm = 12.6 + ((qrPx - 32) / 22) * 3.0;
  const maxAllowedMm = Math.max(12.0, Math.min(15.6, (isPortrait ? Number(cellWidthMm) || 20 : Number(cellHeightMm) || 20) - 3.6));
  const clamped = Math.max(12.0, Math.min(maxAllowedMm, rawMm));
  return Math.round(clamped * 10) / 10;
}

/**
 * Computes auto-fitted typography metrics for the 2D QR boutique editorial label
 * so model name, variant/size badge, SKU, and price stay sharp without clipping.
 */
export function getAutoQrTextMetrics(params: {
  mainName: string;
  variantText?: string;
  skuText: string;
  priceText: string;
  config: ThermalBarcodeConfig;
  infoWidthMm: number;
  qrMm: number;
}): {
  namePt: number;
  variantPt: number;
  sizeBadgePt: number;
  skuPt: number;
  pricePt: number;
  tagPt: number;
} {
  const { mainName, variantText, skuText, priceText, config, infoWidthMm } = params;
  const availPt = Math.max(36, (Number(infoWidthMm) || 26) * 2.83465 * 0.94);

  const isUpper = config.productNameCase === 'uppercase';
  const isNameBold = config.productNameBold !== false;
  const nameBase = Math.min(Number(config.productNameSize) || 7.5, 8.6);
  const nameLen = String(mainName || '').trim().length;
  const nameCharFactor = (isUpper ? 0.62 : 0.52) * (isNameBold ? 1.04 : 1.0);
  const nameFit = nameLen > 0 ? Math.floor((availPt / (nameLen * nameCharFactor)) * 10) / 10 : nameBase;
  const namePt = Math.max(5.4, Math.min(nameBase, nameFit));

  const variantBase = Math.min(Math.max(Number(config.variantSize) || 6.5, 5.2), 7.2);
  const variantLen = String(variantText || '').trim().length;
  const variantCharFactor = config.variantBold ? 0.56 : 0.52;
  const variantFit =
    variantLen > 0 ? Math.floor((availPt / (variantLen * variantCharFactor)) * 10) / 10 : variantBase;
  const variantPt = Math.max(5.0, Math.min(variantBase, variantFit));
  const sizeBadgePt = variantPt;

  const skuBase = Math.min(Number(config.skuSize) || 6.2, 6.8);
  const skuLen = String(skuText || '').trim().length;
  const skuFit = skuLen > 0 ? Math.floor((availPt / (skuLen * 0.62)) * 10) / 10 : skuBase;
  const skuPt = Math.max(4.8, Math.min(skuBase, skuFit));

  const priceBase = Math.min(Number(config.priceSize) || 9.0, 9.8);
  const priceLen = String(priceText || '').trim().length;
  const priceFit = priceLen > 0 ? Math.floor((availPt / (priceLen * 0.56)) * 10) / 10 : priceBase;
  const pricePt = Math.max(6.5, Math.min(priceBase, priceFit));

  const tagPt = Math.max(4.8, Math.min(5.6, Math.round(pricePt * 0.58 * 10) / 10));

  return { namePt, variantPt, sizeBadgePt, skuPt, pricePt, tagPt };
}

export function buildThermalPrintHtml(
  printPages: Array<Array<ThermalPrintItem | null>>,
  config: ThermalBarcodeConfig,
  assets: { qrCache: Map<string, string>; barcodeCache: Map<string, string> }
): string {
  const isTwoLine = config.lineMode === '2';
  const labelWidthMm = Number(config.labelWidthMm) || 50;
  const labelHeightMm = Number(config.labelHeightMm) || 20;
  const twoLineGapMm = Number(config.twoLineGapMm) || 3;
  const isPortrait = config.printOrientation === 'portrait';

  const cellWidthMm = isPortrait ? labelHeightMm : labelWidthMm;
  const cellHeightMm = isPortrait ? labelWidthMm : labelHeightMm;
  const pageHeightMm = isPortrait
    ? (isTwoLine ? labelWidthMm * 2 + twoLineGapMm : labelWidthMm)
    : labelHeightMm;
  const singleCellCssWidth = isTwoLine ? `${cellWidthMm}mm` : '100%';

  const effectiveTransform = getThermalTransformCss(config, 1);
  const fontFam = getThermalFontFamilyCss(config.fontFamily || 'sans-serif');
  const pNameWeight = config.productNameBold ? '700' : '400';
  const pNameStyle = config.productNameItalic ? 'italic' : 'normal';
  const varWeight = config.variantBold ? '700' : '400';
  const varStyle = config.variantItalic ? 'italic' : 'normal';
  const skuWeight = config.skuBold ? '700' : '400';
  const skuStyle = config.skuItalic ? 'italic' : 'normal';
  const priceWeight = config.priceBold ? '800' : '400';
  const priceStyle = config.priceItalic ? 'italic' : 'normal';

  let stickersHtml = '';
  printPages.forEach((row) => {
    stickersHtml += '<div class="print-row-page">';
    row.forEach((item) => {
      if (!item) {
        if (isTwoLine) {
          stickersHtml += `<div class="sticker-cell empty-cell" style="width: ${cellWidthMm}mm; height: ${cellHeightMm}mm; flex-shrink: 0; visibility: hidden;"></div>`;
        }
        return;
      }

      if (item.isDivider) {
        const rawOutletName = String(item.outletName || item.outletCode || 'STORE').trim();
        const outletLabel = escapeHtml(rawOutletName);
        const subtitleStr = String(item.dividerSubtitle || '').trim();
        const outletLen = rawOutletName.length;
        const outletFontPt =
          outletLen > 30
            ? 6.4
            : outletLen > 24
            ? 7.2
            : outletLen > 18
            ? 8.0
            : subtitleStr
            ? 8.6
            : 9.0;
        const pcs = Number(item.totalQty) || 0;
        const skus = Number(item.totalSku) || 0;
        stickersHtml +=
          `<div class="sticker-cell sticker-divider" style="width: ${singleCellCssWidth} !important; height: ${cellHeightMm}mm !important; box-sizing: border-box; padding: 1.1mm 2.2mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; background: #000000; color: #ffffff; overflow: hidden; font-family: ${fontFam};">` +
          `<div style="font-size: 5.2pt; font-weight: 800; letter-spacing: 1.0px; text-transform: uppercase; color: #ffffff; border-bottom: 0.6pt dashed #ffffff; width: 100%; padding-bottom: 0.45mm; margin-bottom: ${
            subtitleStr ? '0.55mm' : '0.8mm'
          };">★ PEMBATAS OUTLET ★</div>` +
          `<div style="font-size: ${outletFontPt}pt; font-weight: 900; line-height: 1.12; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;">${outletLabel}</div>` +
          (subtitleStr
            ? `<div style="font-family: 'JetBrains Mono', monospace; font-size: 6.0pt; font-weight: 700; line-height: 1.1; color: #e2e8f0; letter-spacing: 0.3px; margin-top: 0.3mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;">${escapeHtml(
                subtitleStr
              )}</div>`
            : '') +
          `<div style="font-size: 6.1pt; font-weight: 700; color: #f8fafc; margin-top: ${
            subtitleStr ? '0.45mm' : '0.65mm'
          }; letter-spacing: 0.15px; line-height: 1.1;">` +
          `TOTAL: <b>${pcs} PCS</b>` +
          (skus ? ` &bull; ${skus} SKU` : '') +
          (subtitleStr && item.date ? ` &bull; ${escapeHtml(item.date)}` : '') +
          `</div>` +
          (!subtitleStr && item.date
            ? `<div style="font-size: 5.3pt; font-weight: 600; color: #cbd5e1; margin-top: 0.35mm; line-height: 1.05;">${escapeHtml(
                item.date
              )}</div>`
            : '') +
          `</div>`;
        return;
      }

      const codeValue = String(item.sku || item.barcode || '1234567890').trim();
      const formattedPrice = formatLabelPriceDisplay(item.price, config as any);
      const { mainName, color, qrRow1, barcodeFullName, cleanBaseName, cleanVar } = parseLabelNameAndVariant(
        item.name || '',
        item.size
      );

      const customTagStr = (config.customText || '').trim();
      let priceLineHtml = '';
      if (customTagStr && config.showPrice !== false && formattedPrice) {
        priceLineHtml = `<span style="font-weight: 800;">${escapeHtml(customTagStr)}</span> &bull; ${escapeHtml(formattedPrice)}`;
      } else if (customTagStr) {
        priceLineHtml = `<span style="font-weight: 800;">${escapeHtml(customTagStr)}</span>`;
      } else if (config.showPrice !== false && formattedPrice) {
        priceLineHtml = escapeHtml(formattedPrice);
      }

      if (config.codeType === 'qrcode') {
        const qrDataUrl = assets.qrCache.get(codeValue) || '';
        const qrMm = getQrBoxSizeMm(config.qrSize, cellWidthMm, cellHeightMm, isPortrait);
        const skuDisplay = `${config.skuPrefix || ''}${codeValue}`;
        const hasPrice = config.showPrice !== false && Boolean(formattedPrice);
        const priceDisplay = hasPrice ? formattedPrice : '';
        const infoWidthMm = isPortrait
          ? Math.max(15, cellWidthMm - 3.2)
          : Math.max(16, cellWidthMm - 4.0 - qrMm - 4.2);
        const variantTextForMetrics =
          color && cleanVar
            ? `${color} | ${cleanVar}`
            : color || cleanVar || '';
        const { namePt, variantPt, skuPt, pricePt, tagPt } = getAutoQrTextMetrics({
          mainName: mainName || qrRow1,
          variantText: variantTextForMetrics,
          skuText: skuDisplay,
          priceText: priceDisplay,
          config,
          infoWidthMm,
          qrMm,
        });

        const hasTopName = config.showProductName !== false;
        const hasTopVariant = config.showVariantSize !== false && Boolean(color || cleanVar);
        const hasTopGroup = hasTopName || hasTopVariant;
        const hasBottomSku = config.showSku !== false;
        const hasBottomPriceRow = hasPrice || Boolean(customTagStr);
        const hasBottomGroup = hasBottomSku || hasBottomPriceRow;

        const topGroupHtml = hasTopGroup
          ? `<div style="display: flex; flex-direction: column; gap: 0.55mm; min-width: 0; width: 100%;">` +
            (hasTopName
              ? `<div style="font-size: ${namePt}pt; font-weight: ${pNameWeight}; font-style: ${pNameStyle}; line-height: 1.05; color: #000000; letter-spacing: ${
                  config.productNameCase === 'uppercase' ? '0.02em' : '-0.01em'
                }; text-transform: ${
                  config.productNameCase === 'uppercase' ? 'uppercase' : 'none'
                }; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;${
                  isPortrait ? ' text-align: center;' : ''
                }">${escapeHtml(mainName || qrRow1)}</div>`
              : '') +
            (hasTopVariant
              ? `<div style="display: flex; align-items: baseline; justify-content: ${
                  isPortrait ? 'center' : 'flex-start'
                }; gap: 0.8mm; width: 100%; min-width: 0;">` +
                (color
                  ? `<span style="font-size: ${variantPt}pt; font-weight: ${
                      config.variantBold ? '700' : '600'
                    }; font-style: ${varStyle}; color: #000000; line-height: 1.05; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(
                      color
                    )}</span>`
                  : '') +
                (color && cleanVar
                  ? `<span style="font-size: ${variantPt}pt; font-weight: 400; color: #000000; line-height: 1.05; flex-shrink: 0;">|</span>`
                  : '') +
                (cleanVar
                  ? `<span style="font-size: ${variantPt}pt; font-weight: 800; font-style: ${varStyle}; color: #000000; line-height: 1.05; ${
                      color
                        ? 'flex-shrink: 0; white-space: nowrap;'
                        : 'min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;'
                    }">${escapeHtml(cleanVar)}</span>`
                  : '') +
                `</div>`
              : '') +
            `</div>`
          : '';

        const middleRuleHtml =
          hasTopGroup && hasBottomGroup
            ? `<div style="width: 100%; height: 0; border-top: 0.45pt solid #000000; flex-shrink: 0;"></div>`
            : '';

        const bottomGroupHtml = hasBottomGroup
          ? `<div style="display: flex; flex-direction: column; gap: 0.45mm; min-width: 0; width: 100%;">` +
            (hasBottomSku
              ? `<div style="font-family: 'JetBrains Mono', monospace; font-size: ${skuPt}pt; font-weight: ${
                  config.skuBold ? '700' : '600'
                }; font-style: ${skuStyle}; color: #000000; letter-spacing: 0.25px; line-height: 1.05; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;${
                  isPortrait ? ' text-align: center;' : ''
                }">${escapeHtml(skuDisplay)}</div>`
              : '') +
            (hasBottomPriceRow
              ? `<div style="display: flex; align-items: center; justify-content: ${
                  hasPrice && customTagStr ? 'space-between' : isPortrait ? 'center' : 'flex-start'
                }; gap: 1.0mm; width: 100%; min-width: 0;">` +
                (hasPrice
                  ? `<span style="font-size: ${pricePt}pt; font-weight: ${priceWeight}; font-style: ${priceStyle}; color: #000000; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(
                      priceDisplay
                    )}</span>`
                  : '') +
                (customTagStr
                  ? `<span style="background: #000000; color: #ffffff; padding: 0.3mm 1.0mm; border-radius: 0.45mm; font-size: ${tagPt}pt; font-weight: 800; line-height: 1; letter-spacing: 0.04em; flex-shrink: 0; white-space: nowrap;">${escapeHtml(
                      customTagStr
                    )}</span>`
                  : '') +
                `</div>`
              : '') +
            `</div>`
          : '';

        if (isPortrait) {
          stickersHtml +=
            `<div class="sticker-cell sticker-cell-qr" style="width: ${cellWidthMm}mm !important; height: ${cellHeightMm}mm !important; margin: 0 auto !important; box-sizing: border-box; padding: 2.0mm 1.6mm; display: flex; flex-direction: column; align-items: center; justify-content: center; overflow: hidden; background: #ffffff; color: #000000; font-family: ${fontFam};">` +
            `<div style="width: ${qrMm}mm; height: ${qrMm}mm; flex-shrink: 0; display: flex; align-items: center; justify-content: center;">` +
            (qrDataUrl
              ? `<img src="${qrDataUrl}" style="width:${qrMm}mm;height:${qrMm}mm;display:block;image-rendering:pixelated;" />`
              : '') +
            `</div>` +
            `<div style="width: ${qrMm}mm; height: 0; border-top: 0.6pt solid #000000; margin: 2.0mm 0; flex-shrink: 0;"></div>` +
            `<div class="qr-text-wrap" style="width: 100%; flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; text-align: center;">` +
            topGroupHtml +
            middleRuleHtml +
            bottomGroupHtml +
            `</div>` +
            `</div>`;
        } else {
          stickersHtml +=
            `<div class="sticker-cell sticker-cell-qr" style="width: ${cellWidthMm}mm !important; height: ${cellHeightMm}mm !important; margin: 0 auto !important; box-sizing: border-box; padding: 0 2.0mm; display: flex; flex-direction: row; align-items: center; justify-content: flex-start; overflow: hidden; background: #ffffff; color: #000000; font-family: ${fontFam};">` +
            `<div style="width: ${qrMm}mm; height: ${qrMm}mm; flex-shrink: 0; display: flex; align-items: center; justify-content: center;">` +
            (qrDataUrl
              ? `<img src="${qrDataUrl}" style="width:${qrMm}mm;height:${qrMm}mm;display:block;image-rendering:pixelated;" />`
              : '') +
            `</div>` +
            `<div style="width: 0; height: ${qrMm}mm; border-left: 0.6pt solid #000000; margin: 0 2.0mm; flex-shrink: 0;"></div>` +
            `<div class="qr-text-wrap" style="flex: 1; min-width: 0; height: ${qrMm}mm; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; text-align: left;">` +
            topGroupHtml +
            middleRuleHtml +
            bottomGroupHtml +
            `</div>` +
            `</div>`;
        }
      } else {
        const barcodeSvgHtml =
          assets.barcodeCache.get(codeValue) ||
          `<svg class="barcode-target" data-code="${escapeHtml(codeValue)}"></svg>`;
        const barcodeSkuPt = Math.min(Number(config.skuSize) || 6.5, 7.8);
        const barcodePricePt = Math.min(Number(config.priceSize) || 9.5, 11.0);
        const showBarcodeSize = Boolean(cleanVar) && config.showVariantSize !== false;
        const displayBaseName = cleanBaseName || barcodeFullName;
        const displayFullName = showBarcodeSize ? `${displayBaseName} (${cleanVar})` : displayBaseName;
        const barcodeNamePt = getAutoBarcodeNameFontPt(
          displayFullName,
          Number(config.productNameSize) || 6.8,
          config.productNameCase === 'uppercase',
          Boolean(config.productNameBold),
          cellWidthMm
        );

        stickersHtml +=
          `<div class="sticker-cell is-barcode" style="width: ${singleCellCssWidth} !important; height: ${cellHeightMm}mm !important; box-sizing: border-box; padding: ${
            config.printPaddingMm || 1.0
          }mm 1.4mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; overflow: hidden; background: #ffffff; color: #000000; font-family: ${fontFam};">` +
          `<div class="barcode-svg-wrap" style="width: 100%; display: flex; justify-content: center; align-items: center; overflow: hidden; margin: 0 auto 0.5mm auto;">` +
          barcodeSvgHtml +
          `</div>` +
          `<div class="bottom-info" style="width: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; overflow: hidden; line-height: 1.12;">` +
          (config.showSku !== false
            ? `<div style="font-family: 'JetBrains Mono', monospace; font-size: ${barcodeSkuPt}pt; font-weight: ${skuWeight}; font-style: ${skuStyle}; color: #0f172a; letter-spacing: 0.25px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%;">${escapeHtml(
                config.skuPrefix || ''
              )}${escapeHtml(codeValue)}</div>`
            : '') +
          (priceLineHtml
            ? `<div style="font-size: ${barcodePricePt}pt; font-weight: ${priceWeight}; font-style: ${priceStyle}; color: #000000; margin: 0.25mm 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%;">${priceLineHtml}</div>`
            : '') +
          (config.showProductName
            ? `<div style="font-size: ${barcodeNamePt}pt; font-weight: ${pNameWeight}; font-style: ${pNameStyle}; color: #1e293b; letter-spacing: -0.01em; width: 100%; display: flex; justify-content: center; align-items: baseline; gap: 0.7mm; overflow: hidden; text-transform: ${
                config.productNameCase === 'uppercase' ? 'uppercase' : 'none'
              };" title="${escapeHtml(displayFullName)}">` +
              `<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(displayBaseName)}</span>` +
              (showBarcodeSize
                ? `<span style="flex-shrink: 0; white-space: nowrap;">(${escapeHtml(cleanVar)})</span>`
                : '') +
              `</div>`
            : '') +
          `</div>` +
          `</div>`;
      }
    });
    stickersHtml += '</div>';
  });

  return (
    '<!DOCTYPE html>' +
    '<html>' +
    '<head>' +
    '<meta charset="utf-8">' +
    '<meta name="color-scheme" content="light">' +
    '<title>Thermal Print</title>' +
    '<style>' +
    ':root { color-scheme: light !important; }' +
    '@page { margin: 0; }' +
    '* { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }' +
    'html, body {' +
    '  width: 100% !important;' +
    '  min-width: 100% !important;' +
    '  margin: 0 !important;' +
    '  padding: 0 !important;' +
    '  background: #ffffff !important;' +
    '  color: #000000 !important;' +
    `  font-family: ${fontFam} !important;` +
    '}' +
    '.print-row-page {' +
    '  width: 100% !important;' +
    `  height: ${pageHeightMm}mm !important;` +
    '  page-break-after: always !important;' +
    '  break-after: page !important;' +
    '  page-break-inside: avoid !important;' +
    '  break-inside: avoid !important;' +
    '  margin: 0 auto !important;' +
    '  padding: 0 !important;' +
    '  display: flex !important;' +
    '  flex-direction: row !important;' +
    '  align-items: center !important;' +
    '  justify-content: center !important;' +
    `  gap: ${isTwoLine ? `${twoLineGapMm}mm` : '0'} !important;` +
    '  overflow: hidden !important;' +
    '}' +
    '.print-row-page:last-child {' +
    '  page-break-after: auto !important;' +
    '  break-after: auto !important;' +
    '}' +
    '.sticker-cell {' +
    `  width: ${singleCellCssWidth} !important;` +
    `  height: ${cellHeightMm}mm !important;` +
    '  flex-shrink: 0 !important;' +
    '  overflow: hidden !important;' +
    '  background: #ffffff !important;' +
    '  box-sizing: border-box !important;' +
    (effectiveTransform
      ? `  transform: ${effectiveTransform} !important; transform-origin: center center !important;`
      : '') +
    '}' +
    '.sticker-divider {' +
    '  background: #000000 !important;' +
    '  color: #ffffff !important;' +
    '}' +
    'svg { display: block; margin: 0 auto; max-width: 90%; height: auto; }' +
    'img { display: block; }' +
    '</style>' +
    '</head>' +
    '<body>' +
    stickersHtml +
    '</body>' +
    '</html>'
  );
}

/**
 * Direct In-Page Thermal Print via dedicated hidden iframe (#thermal-print-iframe).
 * Ported directly from CHOCOCHIPS Tools (barcode_printer_raw.html + index_raw_jsx.html),
 * 100% offline via npm jsbarcode & qrcode (zero CDN latency, zero popup tabs).
 */
export async function executeDirectInPageThermalPrint(
  printPages: Array<Array<ThermalPrintItem | null>>,
  config: ThermalBarcodeConfig
): Promise<void> {
  const uniqueCodes = new Set<string>();
  printPages.forEach((row) => {
    row.forEach((item) => {
      if (item && !item.isDivider) {
        uniqueCodes.add(String(item.sku || item.barcode || '1234567890').trim());
      }
    });
  });

  const qrCache = new Map<string, string>();
  const barcodeCache = new Map<string, string>();

  if (config.codeType === 'qrcode') {
    const isPortrait = config.printOrientation === 'portrait';
    const cellWidthMm = isPortrait ? (Number(config.labelHeightMm) || 20) : (Number(config.labelWidthMm) || 50);
    const cellHeightMm = isPortrait ? (Number(config.labelWidthMm) || 50) : (Number(config.labelHeightMm) || 20);
    const qrMm = getQrBoxSizeMm(config.qrSize, cellWidthMm, cellHeightMm, isPortrait);
    const qrRenderPx = Math.max(180, Math.round(qrMm * 16));
    for (const val of uniqueCodes) {
      try {
        const dataUrl = await QRCode.toDataURL(val, {
          width: qrRenderPx,
          margin: 0,
          errorCorrectionLevel: 'M',
          color: { dark: '#000000', light: '#ffffff' },
        });
        qrCache.set(val, dataUrl);
      } catch (err) {
        console.warn('QRCode generation error:', val, err);
      }
    }
  } else {
    const offscreenDiv = document.createElement('div');
    offscreenDiv.style.cssText =
      'position:fixed;left:-9999px;top:-9999px;width:100px;height:100px;overflow:hidden;opacity:0;';
    document.body.appendChild(offscreenDiv);

    try {
      uniqueCodes.forEach((val) => {
        try {
          const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          offscreenDiv.appendChild(svgEl);
          JsBarcode(svgEl, val, {
            format: config.barcodeFormat || 'CODE128',
            width: Number(config.barcodeWidth) || 1.2,
            height: Number(config.barcodeHeight) || 22,
            displayValue: false,
            margin: 0,
            background: 'transparent',
            lineColor: '#000000',
          });
          barcodeCache.set(val, svgEl.outerHTML);
        } catch (err) {
          console.warn('JsBarcode generation error:', val, err);
        }
      });
    } finally {
      offscreenDiv.remove();
    }
  }

  const html = buildThermalPrintHtml(printPages, config, { qrCache, barcodeCache });

  const oldFrame = document.getElementById('thermal-print-iframe');
  if (oldFrame) oldFrame.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'thermal-print-iframe';
  iframe.style.cssText =
    'position:fixed;right:0;bottom:0;width:10px;height:10px;opacity:0.01;pointer-events:none;border:none;z-index:-1;';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!frameDoc) {
    iframe.remove();
    throw new Error('Gagal membuka frame cetak thermal.');
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (err) {
      console.error('Print iframe error:', err);
      window.print();
    }
    setTimeout(() => {
      if (iframe && iframe.parentNode) iframe.remove();
    }, 180_000);
  }, 250);
}
