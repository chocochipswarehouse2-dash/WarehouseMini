import React from 'react';
import { Printer, X } from 'lucide-react';
import { ProductItem } from '../../../types';
import {
  OnlineOrder,
  OnlineMarketplace,
  COURIER_GROUP_LABELS,
} from '../../../services/onlineFulfilmentService';
import { lookupProductBySku } from '../../../utils/productLookup';

interface OnlineLabelA6PrintAreaProps {
  orders: OnlineOrder[];
  qrMap: Record<string, string>;
  productCatalog?: ProductItem[];
  marketplace?: OnlineMarketplace;
  onClose?: () => void;
}

function getSourceDisplayLabel(order: OnlineOrder, fallbackMarketplace?: OnlineMarketplace): string {
  const src = String(order.order_source || '').trim().toLowerCase();
  const mp = String(order.marketplace || fallbackMarketplace || '').trim().toLowerCase();
  if (src === 'tokopedia' || src.includes('tokopedia')) return 'TOKOPEDIA';
  if (mp === 'tiktok' || src === 'tiktok' || src === 'tiktok_app' || src.includes('tiktok')) return 'TIKTOK';
  if (mp === 'website' || src.includes('website')) return 'WEBSITE';
  if (mp === 'woocommerce' || src.includes('woocommerce') || src.startsWith('woo')) return 'WOOCOMMERCE';
  if (mp === 'shopee' || src.includes('shopee')) return 'SHOPEE';
  if (mp) return mp.toUpperCase();
  return 'SHOPEE';
}

function formatLabelAddress(order: OnlineOrder): string {
  const rawAddr = String(order.shipping_address || '').trim();
  const parts: string[] = rawAddr ? [rawAddr] : [];
  const lowerAddr = rawAddr.toLowerCase();
  for (const extra of [order.city, order.province]) {
    const clean = String(extra || '').trim();
    if (!clean) continue;
    if (lowerAddr.includes(clean.toLowerCase())) continue;
    if (parts.some((p) => p.toLowerCase().includes(clean.toLowerCase()))) continue;
    parts.push(clean);
  }
  return parts.join(', ');
}

export const OnlineLabelA6PrintArea: React.FC<OnlineLabelA6PrintAreaProps> = ({
  orders,
  qrMap,
  productCatalog = [],
  marketplace,
  onClose,
}) => {
  if (!orders || orders.length === 0) return null;

  return (
    <>
      <style>{`
        @media print {
          @page {
            size: 100mm 150mm;
            margin: 0mm;
          }
          #online-label-a6-print-area,
          #online-label-a6-print-area * {
            visibility: visible !important;
          }
          #online-label-a6-print-area {
            display: block !important;
            position: relative !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            z-index: 999999 !important;
          }
        }
      `}</style>

      {/* Floating Print Banner untuk Desktop & HP jika dialog cetak tertunda */}
      <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 bg-slate-900 text-white p-3 sm:p-4 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">
              Siap Cetak Label A6 ({orders.length} Paket)
            </div>
            <div className="text-[10px] text-slate-300 truncate">
              Format thermal 100×150mm · Tekan Cetak jika dialog belum muncul
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              try {
                window.print();
              } catch (err) {
                console.error('Print error:', err);
              }
            }}
            className="px-3.5 py-1.5 bg-indigo-500 hover:bg-indigo-600 active:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl transition-colors cursor-pointer"
              title="Tutup banner cetak"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Area Cetak Thermal A6 (100mm x 150mm) */}
      <div id="online-label-a6-print-area" className="hidden print:block bg-white w-full text-black p-0 m-0">
        {orders.map((order, oIdx) => {
          const qrDataUrl = qrMap[order.id] || qrMap[order.order_no] || '';
          const sourceLabel = getSourceDisplayLabel(order, marketplace);
          const courierLabel =
            (order.courier_name || COURIER_GROUP_LABELS[order.courier_group] || 'PENGIRIMAN PAKET').toUpperCase();
          const fullAddress = formatLabelAddress(order);
          const activeItems = (order.items || []).filter((it) => it.item_type !== 'packaging');
          const itemsForTable = order.items && order.items.length > 0 ? order.items : [];
          const totalQty =
            activeItems.length > 0
              ? activeItems.reduce((acc, it) => acc + (Number(it.qty) || 0), 0)
              : itemsForTable.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
          const compactTable = itemsForTable.length > 5;

          return (
            <div
              key={order.id || oIdx}
              className="wms-a6-label-sheet page-break w-full h-[148mm] max-h-[148mm] box-border bg-white relative flex flex-col justify-between overflow-hidden"
              style={{
                pageBreakAfter: oIdx < orders.length - 1 ? 'always' : 'auto',
                breakAfter: oIdx < orders.length - 1 ? 'page' : 'auto',
                pageBreakInside: 'avoid',
                breakInside: 'avoid',
              }}
            >
              <div className="wms-a6-label-frame w-full h-full border-[2px] border-black flex flex-col bg-white box-border text-black overflow-hidden">
                {/* ZONE 1 & 2 & 3: TOP FIXED AREA */}
                <div className="flex flex-col shrink-0">
                  {/* Zone 1: Top Brand, #Urut, Marketplace Badge & Courier */}
                  <div className="border-b-[2px] border-black px-3 py-2 bg-gray-50 flex justify-between items-center gap-2 break-inside-avoid">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <img
                        src="/logo.svg"
                        alt="CHOCOCHIPS"
                        referrerPolicy="no-referrer"
                        className="h-6 object-contain block shrink-0"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                      {order.daily_seq_no && (
                        <span className="border-[2px] border-black px-1.5 py-0.5 text-xs font-mono font-black leading-none shrink-0">
                          #{order.daily_seq_no}
                        </span>
                      )}
                      <span className="border border-black px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider leading-none shrink-0 bg-white">
                        {sourceLabel}
                      </span>
                    </div>
                    <div className="text-sm font-black tracking-wide uppercase leading-tight text-black text-right truncate max-w-[44%]">
                      {courierLabel}
                    </div>
                  </div>

                  {/* Zone 2: Penerima + Pengirim + QR Code */}
                  <div className="flex border-b-[2px] border-black bg-white break-inside-avoid">
                    <div className="flex-1 flex flex-col border-r-[2px] border-black min-w-0">
                      {/* Penerima */}
                      <div className="p-2.5 border-b-[2px] border-black flex-1">
                        <div className="text-[10px] font-black uppercase text-gray-600 mb-0.5">
                          Kepada / Penerima:
                        </div>
                        <div className="text-[16px] font-black uppercase mb-0.5 leading-tight text-black break-words">
                          {order.recipient_name || order.buyer_username || '-'}
                        </div>
                        {order.recipient_phone && (
                          <div className="text-[13px] font-black font-mono text-black mb-1 leading-none">
                            {order.recipient_phone}
                          </div>
                        )}
                        <div className="text-[11.5px] font-bold leading-snug whitespace-pre-wrap text-black break-words">
                          {fullAddress || '-'}
                        </div>
                        {(order.buyer_note || order.seller_note) && (
                          <div className="mt-1.5 pt-1 border-t border-dashed border-gray-400">
                            <span className="text-[9.5px] font-black uppercase text-gray-600 mr-1">
                              NOTE:
                            </span>
                            <span className="text-[11px] font-bold text-black whitespace-pre-wrap break-words">
                              {[order.buyer_note, order.seller_note].filter(Boolean).join(' · ')}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Pengirim */}
                      <div className="p-2 flex items-center justify-between gap-2 shrink-0 bg-white">
                        <div className="flex-1 min-w-0">
                          <div className="text-[8.5px] font-black uppercase text-gray-600 mb-0.5">
                            Dari / Pengirim:
                          </div>
                          <div className="text-[11px] font-black uppercase text-black leading-tight truncate">
                            CHOCOCHIPS — {sourceLabel}
                          </div>
                        </div>
                        {order.buyer_username ? (
                          <div className="px-2 border-l border-gray-300 max-w-[42%] min-w-0">
                            <div className="text-[8.5px] font-black uppercase text-gray-600 mb-0.5">
                              Akun:
                            </div>
                            <div className="text-[10px] font-bold text-gray-800 leading-tight truncate">
                              {order.buyer_username}
                            </div>
                          </div>
                        ) : order.batch_id ? (
                          <div className="px-2 border-l border-gray-300 max-w-[45%] min-w-0">
                            <div className="text-[8.5px] font-black uppercase text-gray-600 mb-0.5">
                              Batch:
                            </div>
                            <div className="text-[9.5px] font-bold font-mono text-gray-800 leading-tight truncate">
                              {order.batch_id}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* QR & ID Column */}
                    <div className="w-[108px] p-2 flex flex-col items-center justify-center shrink-0">
                      {qrDataUrl && (
                        <img
                          src={qrDataUrl}
                          alt="QR Code"
                          className="w-[74px] h-[74px] block object-contain mb-1.5"
                        />
                      )}
                      <div className="text-[9.5px] font-black text-center break-all text-black leading-tight font-mono">
                        {order.order_no}
                      </div>
                      {order.tracking_no && order.tracking_no !== '-' && (
                        <div className="text-[8.5px] font-bold text-center break-all text-neutral-700 leading-tight mt-0.5 font-mono">
                          Resi: {order.tracking_no}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Zone 3: Unboxing Warning Box */}
                  <div className="border-b-[2px] border-black py-1 px-2 bg-gray-100 flex items-center justify-center text-center break-inside-avoid">
                    <div className="text-[8px] font-black text-black tracking-wide uppercase leading-tight">
                      PERHATIAN: JANGAN DITERIMA JIKA KONDISI PAKET RUSAK ATAU SEGEL TERBUKA &bull; MOHON DOKUMENTASIKAN UNBOXING PAKET UNTUK KLAIM KOMPLAIN
                    </div>
                  </div>
                </div>

                {/* Zone 4: Compact Product Table */}
                <div className="p-2.5 bg-white flex-1 flex flex-col min-h-0 overflow-hidden">
                  <div className="text-[11px] font-black uppercase text-gray-700 border-b border-black pb-0.5 mb-1 flex justify-between items-center">
                    <span>ISI PRODUK PESANAN</span>
                    <span className="font-mono text-[10px]">{itemsForTable.length} baris</span>
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <table className={`w-full border-collapse ${compactTable ? 'text-[10px]' : 'text-[11px]'}`}>
                      <thead>
                        <tr className="border-b border-dashed border-black">
                          <th className="text-left py-0.5 w-[6%] font-bold">No</th>
                          <th className="text-left py-0.5 w-[49%] font-bold">Nama Produk</th>
                          <th className="text-left py-0.5 w-[13%] font-bold">Size</th>
                          <th className="text-left py-0.5 w-[22%] font-bold">SKU</th>
                          <th className="text-center py-0.5 w-[10%] font-bold">Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {itemsForTable.length > 0 ? (
                          itemsForTable.map((it, itIdx) => {
                            const lookup = lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size);
                            const cleanName = lookup.found ? lookup.nama_produk : it.nama_produk || it.sku || '-';
                            const size = lookup.found
                              ? lookup.size || '-'
                              : it.size && it.size !== '-' && it.size.toLowerCase() !== 'default'
                                ? it.size
                                : '-';
                            const tagSuffix =
                              it.item_type === 'gift'
                                ? ' [HADIAH]'
                                : it.item_type === 'packaging'
                                  ? ' [KEMASAN]'
                                  : '';
                            return (
                              <tr key={`${order.id}-lbl-${itIdx}`} className="border-b border-dashed border-black">
                                <td className="py-0.5 align-top">{itIdx + 1}.</td>
                                <td className="py-0.5 align-top leading-tight pr-1">
                                  {cleanName}
                                  {tagSuffix && <span className="font-bold">{tagSuffix}</span>}
                                </td>
                                <td className="py-0.5 align-top">{size}</td>
                                <td className="py-0.5 align-top font-mono break-all">{it.sku || ''}</td>
                                <td className="py-0.5 align-top text-center font-bold">{it.qty || 1}</td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-2 text-center border-b border-dashed border-black text-gray-500">
                              Tidak ada detail produk
                            </td>
                          </tr>
                        )}
                        <tr>
                          <td colSpan={4} className="text-right py-1 pr-2 font-bold uppercase">
                            Total Item
                          </td>
                          <td className="text-center py-1 font-black text-[13px]">{totalQty}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};
