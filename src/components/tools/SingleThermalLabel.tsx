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
  getAutoQrTextMetrics,
  getQrBoxSizeMm,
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
  const { mainName, color, qrRow1, barcodeFullName, cleanBaseName, cleanVar } = parseLabelNameAndVariant(
    item.name || '',
    item.size
  );
  const z = isPreview ? zoom : 1;
  const fontFam = getThermalFontFamilyCss(config.fontFamily);
  const isPortrait = config.printOrientation === 'portrait';
  const baseWidthMm = isPortrait ? Number(config.labelHeightMm) || 20 : Number(config.labelWidthMm) || 50;
  const baseHeightMm = isPortrait ? Number(config.labelWidthMm) || 50 : Number(config.labelHeightMm) || 20;
  const qrMm = getQrBoxSizeMm(config.qrSize, baseWidthMm, baseHeightMm, isPortrait);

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

  // Render 2D QR Code via npm QRCode (100% offline, high-DPI sharp data URL)
  useEffect(() => {
    let active = true;
    if (config.codeType === 'qrcode') {
      const qrRenderPx = Math.max(180, Math.round(qrMm * 16));
      QRCode.toDataURL(codeValue, {
        width: qrRenderPx,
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
  }, [config.codeType, qrMm, codeValue]);

  const effectiveTransform = getThermalTransformCss(config, z);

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
    const customTagStr = (config.customText || '').trim();
    const skuDisplay = `${config.skuPrefix || ''}${codeValue}`;
    const hasPrice = config.showPrice !== false && Boolean(formattedPrice);
    const priceDisplay = hasPrice ? formattedPrice : '';
    const infoWidthMm = isPortrait
      ? Math.max(15, baseWidthMm - 3.2)
      : Math.max(16, baseWidthMm - 4.0 - qrMm - 4.2);
    const variantTextForMetrics =
      color && cleanVar
        ? `${color} | ${cleanVar}`
        : color
          ? color
          : cleanVar
            ? `Size | ${cleanVar}`
            : '';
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
    const isUppercaseName = config.productNameCase === 'uppercase';

    const renderQrInfoContent = () => (
      <>
        {hasTopGroup && (
          <div
            style={{ gap: `${0.55 * z}mm` }}
            className="flex flex-col min-w-0 w-full"
          >
            {hasTopName && (
              <div
                style={{
                  fontSize: `${namePt * z}pt`,
                  fontWeight: config.productNameBold ? 700 : 400,
                  fontStyle: config.productNameItalic ? 'italic' : 'normal',
                  lineHeight: 1.05,
                  color: '#000000',
                  letterSpacing: isUppercaseName ? '0.02em' : '-0.01em',
                  textTransform: isUppercaseName ? 'uppercase' : 'none',
                  textAlign: isPortrait ? 'center' : 'left',
                }}
                className="truncate w-full"
                title={mainName || qrRow1}
              >
                {mainName || qrRow1}
              </div>
            )}
            {hasTopVariant && (
              <div
                style={{ gap: `${0.8 * z}mm` }}
                className={`flex items-baseline w-full min-w-0 ${
                  isPortrait ? 'justify-center' : 'justify-start'
                }`}
                title={variantTextForMetrics}
              >
                {color ? (
                  <span
                    style={{
                      fontSize: `${variantPt * z}pt`,
                      fontWeight: config.variantBold ? 700 : 600,
                      fontStyle: config.variantItalic ? 'italic' : 'normal',
                      color: '#000000',
                      lineHeight: 1.05,
                    }}
                    className="min-w-0 truncate"
                  >
                    {color}
                  </span>
                ) : cleanVar ? (
                  <span
                    style={{
                      fontSize: `${variantPt * z}pt`,
                      fontWeight: config.variantBold ? 700 : 600,
                      fontStyle: config.variantItalic ? 'italic' : 'normal',
                      color: '#000000',
                      lineHeight: 1.05,
                    }}
                    className="shrink-0 whitespace-nowrap"
                  >
                    Size
                  </span>
                ) : null}
                {cleanVar && (
                  <>
                    <span
                      style={{
                        fontSize: `${variantPt * z}pt`,
                        fontWeight: 400,
                        color: '#000000',
                        lineHeight: 1.05,
                      }}
                      className="shrink-0"
                    >
                      |
                    </span>
                    <span
                      style={{
                        fontSize: `${variantPt * z}pt`,
                        fontWeight: 800,
                        fontStyle: config.variantItalic ? 'italic' : 'normal',
                        color: '#000000',
                        lineHeight: 1.05,
                      }}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {cleanVar}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {hasTopGroup && hasBottomGroup && (
          <div
            style={{ borderTopWidth: `${0.45 * z}pt`, borderTopStyle: 'solid', borderTopColor: '#000000' }}
            className="w-full h-0 shrink-0"
          />
        )}

        {hasBottomGroup && (
          <div
            style={{ gap: `${0.45 * z}mm` }}
            className="flex flex-col min-w-0 w-full"
          >
            {hasBottomSku && (
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: `${skuPt * z}pt`,
                  fontWeight: config.skuBold ? 700 : 600,
                  fontStyle: config.skuItalic ? 'italic' : 'normal',
                  color: '#000000',
                  letterSpacing: '0.25px',
                  lineHeight: 1.05,
                  textAlign: isPortrait ? 'center' : 'left',
                }}
                className="truncate w-full"
                title={skuDisplay}
              >
                {skuDisplay}
              </div>
            )}
            {hasBottomPriceRow && (
              <div
                style={{ gap: `${1.0 * z}mm` }}
                className={`flex items-center w-full min-w-0 ${
                  hasPrice && customTagStr
                    ? 'justify-between'
                    : isPortrait
                      ? 'justify-center'
                      : 'justify-start'
                }`}
              >
                {hasPrice && (
                  <span
                    style={{
                      fontSize: `${pricePt * z}pt`,
                      fontWeight: config.priceBold ? 800 : 400,
                      fontStyle: config.priceItalic ? 'italic' : 'normal',
                      color: '#000000',
                      lineHeight: 1,
                      letterSpacing: '-0.02em',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                    className="truncate"
                  >
                    {priceDisplay}
                  </span>
                )}
                {customTagStr && (
                  <span
                    style={{
                      backgroundColor: '#000000',
                      color: '#ffffff',
                      padding: `${0.3 * z}mm ${1.0 * z}mm`,
                      borderRadius: `${0.45 * z}mm`,
                      fontSize: `${tagPt * z}pt`,
                      fontWeight: 800,
                      lineHeight: 1,
                      letterSpacing: '0.04em',
                    }}
                    className="shrink-0 whitespace-nowrap"
                  >
                    {customTagStr}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </>
    );

    if (isPortrait) {
      return (
        <div
          style={{
            ...labelStyle,
            padding: `${2.0 * z}mm ${1.6 * z}mm`,
          }}
          className={`bg-white text-black flex flex-col items-center justify-center relative border border-slate-300 print:border-0 ${
            isPreview ? 'shadow-xs rounded-xs select-none' : ''
          }`}
          title={`${codeValue} - ${barcodeFullName}`}
        >
          <div
            style={{ width: `${qrMm * z}mm`, height: `${qrMm * z}mm` }}
            className="shrink-0 flex items-center justify-center bg-white"
          >
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt={codeValue}
                style={{ width: `${qrMm * z}mm`, height: `${qrMm * z}mm`, imageRendering: 'pixelated' }}
                className="block"
              />
            )}
          </div>
          <div
            style={{
              width: `${qrMm * z}mm`,
              borderTopWidth: `${0.6 * z}pt`,
              borderTopStyle: 'solid',
              borderTopColor: '#000000',
              margin: `${2.0 * z}mm 0`,
            }}
            className="h-0 shrink-0"
          />
          <div className="w-full flex-1 min-h-0 flex flex-col justify-between overflow-hidden text-center">
            {renderQrInfoContent()}
          </div>
        </div>
      );
    }

    return (
      <div
        style={{
          ...labelStyle,
          padding: `0 ${2.0 * z}mm`,
        }}
        className={`bg-white text-black flex flex-row items-center justify-start relative border border-slate-300 print:border-0 ${
          isPreview ? 'shadow-xs rounded-xs select-none' : ''
        }`}
        title={`${codeValue} - ${barcodeFullName}`}
      >
        <div
          style={{ width: `${qrMm * z}mm`, height: `${qrMm * z}mm` }}
          className="shrink-0 flex items-center justify-center bg-white"
        >
          {qrDataUrl && (
            <img
              src={qrDataUrl}
              alt={codeValue}
              style={{ width: `${qrMm * z}mm`, height: `${qrMm * z}mm`, imageRendering: 'pixelated' }}
              className="block"
            />
          )}
        </div>

        <div
          style={{
            height: `${qrMm * z}mm`,
            borderLeftWidth: `${0.6 * z}pt`,
            borderLeftStyle: 'solid',
            borderLeftColor: '#000000',
            margin: `0 ${2.0 * z}mm`,
          }}
          className="w-0 shrink-0"
        />

        <div
          style={{ height: `${qrMm * z}mm` }}
          className="flex-1 min-w-0 flex flex-col justify-between overflow-hidden text-left"
        >
          {renderQrInfoContent()}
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
