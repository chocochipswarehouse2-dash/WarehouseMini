import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export interface LabelItem {
  id: string;
  pengirim_nama: string;
  pengirim_telp: string;
  penerima_nama: string;
  penerima_telp: string;
  penerima_alamat: string;
  deskripsi: string;
  ekspedisi: string;
  resi: string;
  invoice_no: string; // ID Paket
  qr_content: string;
  qr_data_url?: string;
  // Metadata histori (TIDAK PERNAH dicetak pada stiker label A6)
  pic_store?: string;
  source_mode?: 'manual' | 'csv_import';
}

export const generatePackageId = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PKG-${year}${month}${day}-${rand}`;
};

export const createQrDataUrl = async (text: string): Promise<string> => {
  try {
    return await QRCode.toDataURL(text, {
      width: 180,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    });
  } catch (err) {
    console.error('Error generating QR code:', err);
    return '';
  }
};

export const QrCodeImage: React.FC<{ text: string; size?: number; className?: string }> = ({
  text,
  size = 64,
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let isMounted = true;
    if (!text) {
      setDataUrl('');
      return;
    }
    createQrDataUrl(text).then((url) => {
      if (isMounted) setDataUrl(url);
    });
    return () => {
      isMounted = false;
    };
  }, [text]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-[7px] font-mono text-gray-400 ${className}`}
      >
        QR...
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt="QR Code"
      width={size}
      height={size}
      className={`block object-contain ${className}`}
    />
  );
};

interface LabelPaketA6PrintAreaProps {
  labels: LabelItem[];
  printAreaId: string;
  isPrintingActive: boolean;
}

/**
 * Area cetak thermal A6 (105mm x 148mm) tunggal untuk Label Paket.
 * Nama PIC Store sengaja TIDAK dirender di mana pun pada dokumen cetak ini.
 */
export const LabelPaketA6PrintArea: React.FC<LabelPaketA6PrintAreaProps> = ({
  labels,
  printAreaId,
  isPrintingActive,
}) => {
  return (
    <>
      {isPrintingActive && (
        <style>{`
          @media print {
            :root {
              color-scheme: light !important;
            }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              color: #000000 !important;
              color-scheme: light !important;
              width: 105mm !important;
              height: 148mm !important;
              overflow: visible !important;
            }
            body * {
              visibility: hidden !important;
            }
            #${printAreaId}, #${printAreaId} * {
              visibility: visible !important;
            }
            #${printAreaId} {
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              width: 105mm !important;
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              color: #000000 !important;
              z-index: 999999 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            @page {
              size: 105mm 148mm;
              margin: 0 !important;
            }
            .page-break-paket {
              box-sizing: border-box !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
            .page-break-paket:not(:last-child) {
              page-break-after: always !important;
              break-after: page !important;
            }
            .page-break-paket:last-child {
              page-break-after: avoid !important;
              break-after: avoid !important;
            }
          }
        `}</style>
      )}

      <div id={printAreaId} className="hidden print:block text-black bg-white">
        {labels.map((lbl, idx) => (
          <div
            key={lbl.id || idx}
            className="page-break-paket wms-a6-label-sheet w-[105mm] h-[148mm] box-border bg-white"
          >
            <div className="w-full h-full p-[3.5mm] box-border flex flex-col">
              <div className="wms-a6-label-frame w-full h-full border-[2px] border-black flex flex-col justify-between box-border">
                {/* TOP SECTION: Header & Courier Info */}
                <div>
                  {/* 1. Header Bar: EKSPEDISI & ID PAKET */}
                  <div className="border-b-[2px] border-black p-3 bg-white flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[16px] font-black tracking-wider uppercase leading-tight break-words">
                        {lbl.ekspedisi || 'REGULAR'}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[9.5px] font-bold text-gray-500 uppercase">ID PAKET</div>
                      <div className="text-[12.5px] font-black font-mono tracking-tight whitespace-nowrap">
                        {lbl.invoice_no || '-'}
                      </div>
                    </div>
                  </div>

                  {/* 2. Addresses Area: Penerima & Pengirim + QR */}
                  <div className="border-b-[2px] border-black flex">
                    {/* Penerima & Pengirim (Left Box) */}
                    <div className="flex-1 min-w-0 p-2.5 border-r-[2px] border-black flex flex-col justify-between">
                      {/* Penerima */}
                      <div className="mb-2.5 min-w-0">
                        <div className="text-[8.5px] font-black uppercase text-gray-600 mb-0.5 tracking-wider">
                          PENERIMA:
                        </div>
                        <div className="text-[13.5px] font-black leading-tight text-black mb-1 break-words">
                          {lbl.penerima_nama || '-'}
                        </div>
                        <div className="text-[10.5px] font-bold text-gray-800 leading-snug whitespace-pre-wrap break-words">
                          {lbl.penerima_alamat || '-'}
                        </div>
                        {lbl.penerima_telp && (
                          <div className="text-[10.5px] font-black font-mono text-black mt-1">
                            Telp: {lbl.penerima_telp}
                          </div>
                        )}
                      </div>

                      {/* Pengirim (2 baris ringkas anti-tabrakan garis QR) */}
                      <div className="pt-2 border-t border-dashed border-gray-400 min-w-0">
                        <div className="text-[8.5px] font-black uppercase text-gray-600 mb-0.5">
                          PENGIRIM:
                        </div>
                        <div className="text-[10.5px] font-black text-black leading-tight break-words">
                          {lbl.pengirim_nama || 'CHOCOCHIPS'}
                        </div>
                        {lbl.pengirim_telp && (
                          <div className="text-[10px] font-bold font-mono text-gray-800 leading-tight mt-0.5 whitespace-nowrap">
                            <span className="font-sans font-black uppercase text-gray-600 text-[8.5px] mr-1">
                              No. Telp:
                            </span>
                            {lbl.pengirim_telp}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* QR Code and ID */}
                    <div className="w-[104px] p-2 flex flex-col items-center justify-center shrink-0">
                      {lbl.qr_data_url ? (
                        <img
                          src={lbl.qr_data_url}
                          alt="QR Code"
                          className="w-[72px] h-[72px] block object-contain mb-1.5"
                        />
                      ) : (
                        <QrCodeImage
                          text={lbl.qr_content || `Manual paket + ID: ${lbl.invoice_no}`}
                          size={72}
                        />
                      )}
                      <div className="text-[9.5px] font-black text-center break-all mb-0.5 text-black leading-tight">
                        ID: {lbl.invoice_no || '-'}
                      </div>
                    </div>
                  </div>

                  {/* 3. Warning Box */}
                  <div className="border-b-[2px] border-black py-1.5 px-2 bg-gray-100 flex items-center justify-center text-center break-inside-avoid">
                    <div className="text-[8px] font-black text-black tracking-wide uppercase leading-tight">
                      ⚠️ PERHATIAN: JANGAN DITERIMA JIKA KONDISI PAKET RUSAK ATAU SEGEL TERBUKA &bull; MOHON DOKUMENTASIKAN PENERIMAAN DAN UNBOXING PAKET UNTUK KLAIM KOMPLAIN PAKET YANG DITERIMA
                    </div>
                  </div>
                </div>

                {/* BOTTOM DYNAMIC AREA: Catatan / Deskripsi */}
                <div className="wms-a6-clip p-3 bg-white flex-1 flex flex-col min-h-0">
                  <div className="text-[11px] font-black uppercase text-gray-600 border-b border-black pb-1 mb-2 shrink-0">
                    CATATAN / DESKRIPSI PAKET
                  </div>
                  <div className="text-[13px] font-bold text-black whitespace-pre-wrap break-words flex-1">
                    {lbl.deskripsi || '-'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
};
