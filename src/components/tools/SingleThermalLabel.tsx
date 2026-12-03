import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {
  formatLabelPriceDisplay,
  parseLabelNameAndVariant,
} from '../../utils/csvToolsUtils';
import {
  ThermalBarcodeConfig,
  ThermalPrintItem,
  getAutoBarcodeNameFontPt,
  getThermalFontFamilyCss,
  getThermalTransformCss,
} from '../../utils/thermalBarcodeEngine';

interface SingleThermalLabelProps {
  item: ThermalPrintItem;
  config: ThermalBarcodeConfig;
  zoom?: number;
  isPreview?: boolean;
}

export const SingleThermalLabel: React.FC<SingleThermalLabelProps> = ({
  item,
  config,
  zoom = 1,
  isPreview = false,
}) => {
  const barcodeRef = useRef<SVGSVGElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const codeValue = String(item.sku || item.barcode || '1234567890').trim();
  const formattedPrice = formatLabelPriceDisplay(item.price, config as any);
  const { qrRow1, qrRow2, barcodeFullName, cleanBaseName, cleanVar } = parseLabelNameAndVariant(
    item.name || '',
    item.size
  );
  const z = isPreview ? zoom : 1;
  const fontFam = getThermalFontFamilyCss(config.fontFamily);

  // Render 1D Barcode via npm JsBarcode
  useEffect(() => {
    if (config.codeType === 'barcode' && barcodeRef.current) {
      try {
        barcodeRef.current.innerHTML = '';
        JsBarcode(barcodeRef.current, codeValue, {
          format: (config.barcodeFormat || 'CODE128') as any,
          width: (Number(config.barcodeWidth) || 1.2) * z,
          height: (Number(config.barcodeHeight) || 22) * z,
          displayValue: false,
          margin: 0,
          background: 'transparent',
          lineColor: '#000000',
        });
      } catch (err) {
        console.warn('Preview barcode render error:', err);
      }
    }
  }, [config.codeType, config.barcodeFormat, config.barcodeWidth, config.barcodeHeight, codeValue, z]);

  // Render 2D QR Code via npm QRCode (100% offline, sharp data URL)
  useEffect(() => {
    let active = true;
    if (config.codeType === 'qrcode') {
      const qrPx = Math.round((Number(config.qrSize) || 42) * z);
      QRCode.toDataURL(codeValue, {
        width: qrPx * 2,
        margin: 0,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' },
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch((err) => {
          console.warn('Preview QRCode render error:', err);
          if (active) setQrDataUrl('');
        });
    }
    return () => {
      active = false;
    };
  }, [config.codeType, config.qrSize, codeValue, z]);

  const effectiveTransform = getThermalTransformCss(config, z);
  const isPortrait = config.printOrientation === 'portrait';
  const baseWidthMm = isPortrait ? Number(config.labelHeightMm) || 20 : Number(config.labelWidthMm) || 50;
  const baseHeightMm = isPortrait ? Number(config.labelWidthMm) || 50 : Number(config.labelHeightMm) || 20;

  const labelStyle: React.CSSProperties = {
    width: `${baseWidthMm * z}mm`,
    height: `${baseHeightMm * z}mm`,
    padding: `${(Number(config.printPaddingMm) || 1.0) * z}mm`,
    boxSizing: 'border-box',
    overflow: 'hidden',
    fontFamily: fontFam,
    transform: effectiveTransform || undefined,
    transformOrigin: 'center center',
    transition: 'transform 0.25s ease',
  };

  if (config.codeType === 'qrcode') {
    const qrPx = Math.round((Number(config.qrSize) || 42) * z);
    const hasPriceOrCustom =
      (config.showPrice !== false && Boolean(formattedPrice)) || Boolean(config.customText?.trim());

    return (
      <div
        style={labelStyle}
        className={`bg-white text-slate-900 flex ${
          isPortrait ? 'flex-col justify-center text-center' : 'flex-row items-center'
        } relative border border-slate-300 print:border-0 ${
          isPreview ? 'shadow-xs rounded-xs select-none' : ''
        }`}
        title={`${codeValue} - ${barcodeFullName}`}
      >
        <div
          style={{
            width: `${qrPx}px`,
            height: `${qrPx}px`,
            marginRight: isPortrait ? 0 : `${2.0 * z}mm`,
            marginBottom: isPortrait ? `${1.0 * z}mm` : 0,
          }}
          className="shrink-0 flex items-center justify-center bg-white"
        >
          {qrDataUrl && (
            <img
              src={qrDataUrl}
              alt={codeValue}
              style={{ width: `${qrPx}px`, height: `${qrPx}px`, imageRendering: 'pixelated' }}
              className="block"
            />
          )}
        </div>

        <div
          className={`flex-1 min-w-0 flex flex-col justify-between h-full overflow-hidden ${
            isPortrait ? 'text-center items-center' : 'text-left'
          }`}
          style={{ padding: `${0.4 * z}mm 0` }}
        >
          {config.showProductName && (
            <div
              style={{
                fontSize: `${(Number(config.productNameSize) || 7.5) * z}pt`,
                fontWeight: config.productNameBold ? 700 : 400,
                fontStyle: config.productNameItalic ? 'italic' : 'normal',
                textTransform: config.productNameCase === 'uppercase' ? 'uppercase' : 'none',
                lineHeight: 1.15,
              }}
              className="truncate text-slate-950 w-full"
              title={qrRow1}
            >
              {qrRow1}
            </div>
          )}
          {config.showVariantSize && qrRow2 ? (
            <div
              style={{
                fontSize: `${(Number(config.variantSize) || 7.0) * z}pt`,
                fontWeight: config.variantBold ? 700 : 400,
                fontStyle: config.variantItalic ? 'italic' : 'normal',
                lineHeight: 1.15,
              }}
              className="text-slate-700 truncate w-full"
              title={qrRow2}
            >
              {qrRow2}
            </div>
          ) : null}
          {config.showSku !== false && (
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: `${(Number(config.skuSize) || 6.5) * z}pt`,
                fontWeight: config.skuBold ? 700 : 400,
                fontStyle: config.skuItalic ? 'italic' : 'normal',
                lineHeight: 1.1,
              }}
              className="text-slate-600 truncate w-full"
            >
              {config.skuPrefix || ''}
              {codeValue}
            </div>
          )}
          {hasPriceOrCustom && (
            <div
              style={{
                fontSize: `${(Number(config.priceSize) || 9.0) * z}pt`,
                fontWeight: config.priceBold ? 800 : 400,
                fontStyle: config.priceItalic ? 'italic' : 'normal',
                lineHeight: 1.1,
              }}
              className="text-slate-950 truncate tracking-tight w-full"
            >
              {config.customText && config.customText.trim() ? (
                <span>
                  <span style={{ fontWeight: 800 }}>{config.customText.trim()}</span>
                  {config.showPrice !== false && formattedPrice ? ` • ${formattedPrice}` : ''}
                </span>
              ) : (
                <span>{formattedPrice}</span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 1D Barcode Layout (matching thermalBarcodeEngine print output)
  const barcodeSkuPt = Math.min(Number(config.skuSize) || 6.5, 7.8) * z;
  const barcodePricePt = Math.min(Number(config.priceSize) || 9.5, 11.0) * z;
  const showBarcodeSize = Boolean(cleanVar) && config.showVariantSize !== false;
  const displayBaseName = cleanBaseName || barcodeFullName;
  const displayFullName = showBarcodeSize ? `${displayBaseName} (${cleanVar})` : displayBaseName;
  const barcodeNamePt =
    getAutoBarcodeNameFontPt(
      displayFullName,
      Number(config.productNameSize) || 6.8,
      config.productNameCase === 'uppercase',
      Boolean(config.productNameBold),
      baseWidthMm
    ) * z;
  const hasPriceOrCustom =
    (config.showPrice !== false && Boolean(formattedPrice)) || Boolean(config.customText?.trim());

  return (
    <div
      style={{
        ...labelStyle,
        paddingLeft: `${1.4 * z}mm`,
        paddingRight: `${1.4 * z}mm`,
      }}
      className={`bg-white text-slate-900 flex flex-col justify-center items-center text-center relative border border-slate-300 print:border-0 ${
        isPreview ? 'shadow-xs rounded-xs select-none' : ''
      }`}
      title={`${codeValue} - ${displayFullName}`}
    >
      <div
        className="w-full flex justify-center items-center overflow-hidden"
        style={{ marginBottom: `${0.5 * z}mm` }}
      >
        <svg ref={barcodeRef} className="max-w-[90%] block mx-auto" />
      </div>

      <div
        className="w-full flex flex-col justify-center items-center text-center overflow-hidden"
        style={{ lineHeight: 1.12 }}
      >
        {config.showSku !== false && (
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: `${barcodeSkuPt}pt`,
              fontWeight: config.skuBold ? 700 : 400,
              fontStyle: config.skuItalic ? 'italic' : 'normal',
              letterSpacing: '0.25px',
            }}
            className="text-slate-900 truncate w-full"
            title={codeValue}
          >
            {config.skuPrefix || ''}
            {codeValue}
          </div>
        )}
        {hasPriceOrCustom && (
          <div
            style={{
              fontSize: `${barcodePricePt}pt`,
              fontWeight: config.priceBold ? 800 : 400,
              fontStyle: config.priceItalic ? 'italic' : 'normal',
              margin: `${0.25 * z}mm 0`,
            }}
            className="text-black truncate w-full"
          >
            {config.customText && config.customText.trim() ? (
              <span>
                <span style={{ fontWeight: 800 }}>{config.customText.trim()}</span>
                {config.showPrice !== false && formattedPrice ? ` • ${formattedPrice}` : ''}
              </span>
            ) : (
              <span>{formattedPrice}</span>
            )}
          </div>
        )}
        {config.showProductName && (
          <div
            style={{
              fontSize: `${barcodeNamePt}pt`,
              letterSpacing: '-0.01em',
              fontWeight: config.productNameBold ? 700 : 400,
              fontStyle: config.productNameItalic ? 'italic' : 'normal',
              textTransform: config.productNameCase === 'uppercase' ? 'uppercase' : 'none',
              gap: `${0.7 * z}mm`,
            }}
            className="flex justify-center items-baseline text-slate-800 w-full overflow-hidden"
            title={displayFullName}
          >
            <span className="min-w-0 truncate">{displayBaseName}</span>
            {showBarcodeSize && <span className="shrink-0 whitespace-nowrap">({cleanVar})</span>}
          </div>
        )}
      </div>
    </div>
  );
};
