import React from 'react';
import { Printer, X } from 'lucide-react';
import { ProductItem } from '../../types';
import {
  INTERNAL_COURIER_GROUP_LABELS,
  InternalPlannedCourierBlock,
  InternalPlannedShipmentWithSeq,
  InternalRequestHeader,
  InternalRequestShipment,
  InternalRequestStockInfo,
  classifyInternalCourierGroup,
  sortInternalPickingItemsByLocation,
} from '../../services/internalRequestService';
import { lookupProductBySku } from '../../utils/productLookup';
import {
  A4_PRINT_PAGE_STYLE,
  getCourierPrintColorStyle,
} from '../../utils/printSessionGuard';
import { getAreaFromLokasi } from '../../services/supabase';

// =========================================================================
// 1. LEMBAR CEKLIS ADMIN A4 (INTERNAL REQUEST)
// =========================================================================

interface InternalChecklistA4PrintViewProps {
  plannedShipments: InternalPlannedShipmentWithSeq[];
  requestMap: Map<string, InternalRequestHeader>;
  seqDate: string;
  stockMap: Map<string, InternalRequestStockInfo>;
  productCatalog: ProductItem[];
  onClose?: () => void;
}

export const InternalChecklistA4PrintView: React.FC<InternalChecklistA4PrintViewProps> = ({
  plannedShipments,
  requestMap,
  seqDate,
  stockMap,
  productCatalog,
  onClose,
}) => {
  if (!plannedShipments || plannedShipments.length === 0) return null;
  const printedAtStr = new Date().toLocaleString('id-ID');

  const grouped = new Map<string, InternalPlannedShipmentWithSeq[]>();
  for (const entry of plannedShipments) {
    const grp = entry.courierGroup || classifyInternalCourierGroup(entry.shipment);
    if (!grouped.has(grp)) grouped.set(grp, []);
    grouped.get(grp)!.push(entry);
  }
  const blocks = Array.from(grouped.entries());

  return (
    <>
      <style>{A4_PRINT_PAGE_STYLE}</style>
      <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 bg-slate-900 text-white p-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">
              Siap Cetak Lembar Ceklis Admin A4 ({plannedShipments.length} Paket)
            </div>
            <div className="text-[10px] text-slate-300">Tekan Cetak jika dialog print belum muncul</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak
          </button>
          {onClose && (
            <button type="button" onClick={onClose} className="p-1.5 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="hidden print:block bg-white text-black wms-a4-print-root">
        {blocks.map(([grp, list], bIdx) => {
          const label = INTERNAL_COURIER_GROUP_LABELS[grp as keyof typeof INTERNAL_COURIER_GROUP_LABELS] || grp;
          const headerCourierStyle = getCourierPrintColorStyle(grp, label);
          return (
            <div key={grp} className={bIdx > 0 ? 'wms-print-page-break' : ''}>
              <table className="w-full border-collapse text-[9px]">
                <thead>
                  <tr>
                    <th
                      colSpan={8}
                      style={{
                        border: 'none',
                        padding: '0 0 6px 0',
                        backgroundColor: '#ffffff',
                        textAlign: 'left',
                        fontWeight: 'normal',
                      }}
                    >
                      <div className="flex justify-between items-start border-b-2 border-black pb-1.5">
                        <div>
                          <h1 className="text-base font-black uppercase tracking-tight leading-tight">
                            LEMBAR CEKLIS ADMIN INTERNAL REQUEST —{' '}
                            <span style={headerCourierStyle}>{label.toUpperCase()}</span>
                          </h1>
                          <div className="text-[9.5px] mt-0.5 text-black font-normal">
                            Tgl Urutan: <b>{seqDate}</b> · No:{' '}
                            <b>
                              #{list[0]?.seqNo ?? '-'} – #{list[list.length - 1]?.seqNo ?? '-'}
                            </b>{' '}
                            ({list.length} paket) · Dicetak: {printedAtStr}
                          </div>
                        </div>
                        <div className="text-right text-[9.5px] font-mono font-semibold shrink-0 pt-0.5">
                          Admin Ceklis: _______________
                        </div>
                      </div>
                    </th>
                  </tr>
                  <tr className="bg-slate-100 uppercase font-bold text-[8.5px]">
                    <th className="border border-black px-1.5 py-1 text-center w-[5%]">No</th>
                    <th className="border border-black px-1.5 py-1 text-left w-[15%]">No. Paket / Kampanye</th>
                    <th className="border border-black px-1.5 py-1 text-left w-[19%]">Penerima &amp; Catatan</th>
                    <th className="border border-black px-1.5 py-1 text-left w-[12%]">SKU</th>
                    <th className="border border-black px-1.5 py-1 text-left w-[24%]">Nama Produk</th>
                    <th className="border border-black px-1.5 py-1 text-center w-[6%]">Size</th>
                    <th className="border border-black px-1.5 py-1 text-center w-[5%]">Qty</th>
                    <th className="border border-black px-1.5 py-1 text-left w-[14%]">Lokasi / Ceklis</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((entry) => {
                    const s = entry.shipment;
                    const hdr = requestMap.get(s.request_id);
                    const items = (s.items || []).filter(
                      (it) => it.item_status !== 'cancelled' && it.item_status !== 'sold_out'
                    );
                    const rows = items.length > 0 ? items : [{ id: 'empty', item_type: 'non_catalog' as const, sku: '-', nama_produk: 'Belum ada item', size: '-', qty: 0, item_status: 'ready' as const }];
                    return rows.map((it, idx) => {
                      const isFirst = idx === 0;
                      const isCatalog = it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG';
                      const master = isCatalog ? lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size) : null;
                      const cleanName = master?.found ? master.nama_produk : it.nama_produk;
                      const cleanSize = master?.found ? master.size || '-' : it.size || '-';
                      const avail = isCatalog ? stockMap.get(it.sku.trim().toUpperCase()) : undefined;
                      const lokText = isCatalog
                        ? avail?.primaryLokasi && avail.primaryLokasi !== '-'
                          ? `${avail.primaryLokasi} [${avail.warehouseTotalQty}]`
                          : it.lokasi || 'KOSONG'
                        : 'NON-JUALAN';

                      return (
                        <tr key={`${s.id}-${it.id}-${idx}`} className={isFirst ? 'border-t-2 border-black' : ''}>
                          {isFirst && (
                            <>
                              <td rowSpan={rows.length} className="border border-black px-1 py-1 text-center font-mono font-black text-[10px] align-top">
                                #{entry.seqNo}
                              </td>
                              <td rowSpan={rows.length} className="border border-black px-1.5 py-1 align-top">
                                <div className="font-mono font-bold text-[9px]">{s.shipment_no}</div>
                                <div className="font-mono text-[8px] text-gray-600">{s.request_no}</div>
                                {hdr?.title && <div className="text-[8px] leading-tight mt-0.5">{hdr.title}</div>}
                                <div className="text-[8px] font-bold mt-0.5">{s.courier_name}</div>
                                {s.tracking_no && <div className="font-mono text-[8px]">Resi: {s.tracking_no}</div>}
                              </td>
                              <td rowSpan={rows.length} className="border border-black px-1.5 py-1 align-top">
                                <div className="font-bold text-[9px]">{s.recipient_name}</div>
                                {s.social_handle && <div className="text-[8px]">{s.social_handle}</div>}
                                <div className="font-mono text-[8px]">{s.recipient_phone}</div>
                                {s.package_notes && (
                                  <div className="text-[8px] italic mt-0.5">Note: {s.package_notes}</div>
                                )}
                              </td>
                            </>
                          )}
                          <td className="border border-black px-1.5 py-1 font-mono text-[8.5px] align-top">
                            {isCatalog ? it.sku : 'NON-JUALAN'}
                          </td>
                          <td className="border border-black px-1.5 py-1 align-top leading-tight">
                            {cleanName}
                            {!isCatalog && <span className="font-bold"> [MANUAL]</span>}
                          </td>
                          <td className="border border-black px-1 py-1 text-center align-top">{cleanSize}</td>
                          <td className="border border-black px-1 py-1 text-center font-bold align-top">{it.qty}</td>
                          <td className="border border-black px-1.5 py-1 align-top">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[8px] font-bold">{lokText}</span>
                              <span className="inline-block w-3 h-3 border border-black shrink-0" />
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </>
  );
};

// =========================================================================
// 2. SJ PICKING A4 BER-QR #OUT (INTERNAL REQUEST)
// =========================================================================

interface InternalPickingSjA4PrintViewProps {
  blocks: InternalPlannedCourierBlock[];
  invoiceMap: Map<string, string>;
  qrMap: Record<string, string>;
  stockMap: Map<string, InternalRequestStockInfo>;
  onClose?: () => void;
}

export const InternalPickingSjA4PrintView: React.FC<InternalPickingSjA4PrintViewProps> = ({
  blocks,
  invoiceMap,
  qrMap,
  stockMap,
  onClose,
}) => {
  if (!blocks || blocks.length === 0) return null;
  const printedAtStr = new Date().toLocaleString('id-ID');

  return (
    <>
      <style>{A4_PRINT_PAGE_STYLE}</style>
      <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 bg-slate-900 text-white p-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">
              Siap Cetak SJ Picking A4 ({blocks.length} Blok)
            </div>
            <div className="text-[10px] text-slate-300">Scan QR #OUT dengan App Picking / WA Gudang</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak
          </button>
          {onClose && (
            <button type="button" onClick={onClose} className="p-1.5 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="hidden print:block bg-white text-black wms-a4-print-root">
        {blocks.map((block, bIdx) => {
          const inv = invoiceMap.get(block.batchNoSj) || block.existingInvoicePicking || '';
          const qrUrl = qrMap[block.batchNoSj] || (inv ? qrMap[inv] : '') || '';
          const sortedItems = sortInternalPickingItemsByLocation(
            block.pickingItems.map((it) => {
              const avail = stockMap.get(it.sku);
              const lok = avail?.primaryLokasi && avail.primaryLokasi !== '-' ? avail.primaryLokasi : 'KOSONG';
              return {
                ...it,
                lokasi: lok,
                area: avail?.primaryArea || getAreaFromLokasi(lok),
                whQty: avail?.warehouseTotalQty ?? 0,
              };
            }),
            (it) => it.lokasi
          );

          return (
            <div key={block.batchNoSj} className={bIdx > 0 ? 'wms-print-page-break' : ''}>
              <div className="flex items-start justify-between border-b-2 border-black pb-2 mb-2">
                <div>
                  <h1 className="text-base font-black uppercase tracking-tight">
                    SJ PICKING INTERNAL REQUEST — {block.label.toUpperCase()}
                  </h1>
                  <div className="text-[10px] mt-0.5 space-y-0.5">
                    <div>
                      Batch: <b className="font-mono">{block.batchNoSj}</b> · Urut:{' '}
                      <b className="font-mono">
                        #{block.seqStart}–#{block.seqEnd}
                      </b>{' '}
                      ({block.totalOrders} paket, {block.totalPickQty} pcs jualan)
                    </div>
                    {inv && (
                      <div>
                        Invoice Picking: <b className="font-mono">#OUT {inv}</b>
                      </div>
                    )}
                    <div className="text-[8.5px] text-gray-700">Dicetak: {printedAtStr}</div>
                  </div>
                </div>
                {qrUrl && (
                  <div className="text-center shrink-0">
                    <img src={qrUrl} alt="QR Picking" className="w-[74px] h-[74px] mx-auto block" />
                    <div className="text-[7.5px] font-mono font-bold mt-0.5">
                      {inv ? `#OUT ${inv}` : block.batchNoSj}
                    </div>
                  </div>
                )}
              </div>

              <table className="w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="bg-slate-100 uppercase font-bold text-[8.5px]">
                    <th className="border border-black px-1.5 py-1 w-[5%] text-center">No</th>
                    <th className="border border-black px-1.5 py-1 w-[13%] text-left">Lokasi</th>
                    <th className="border border-black px-1.5 py-1 w-[16%] text-left">SKU</th>
                    <th className="border border-black px-1.5 py-1 w-[32%] text-left">Nama Produk</th>
                    <th className="border border-black px-1.5 py-1 w-[7%] text-center">Size</th>
                    <th className="border border-black px-1.5 py-1 w-[7%] text-center">Qty</th>
                    <th className="border border-black px-1.5 py-1 w-[14%] text-left">Untuk Urut</th>
                    <th className="border border-black px-1.5 py-1 w-[6%] text-center">Cek</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedItems.map((it, idx) => (
                    <tr key={it.sku}>
                      <td className="border border-black px-1.5 py-1 text-center">{idx + 1}</td>
                      <td className="border border-black px-1.5 py-1 font-mono font-bold">
                        {it.lokasi} [{it.whQty}]
                      </td>
                      <td className="border border-black px-1.5 py-1 font-mono font-bold">{it.sku}</td>
                      <td className="border border-black px-1.5 py-1 leading-tight">{it.nama_produk}</td>
                      <td className="border border-black px-1.5 py-1 text-center">{it.size}</td>
                      <td className="border border-black px-1.5 py-1 text-center font-black text-[10.5px]">
                        {it.qty_req}
                      </td>
                      <td className="border border-black px-1.5 py-1 font-mono text-[8.5px]">
                        {it.orderSeqNos.map((n) => `#${n}`).join(', ')}
                      </td>
                      <td className="border border-black px-1.5 py-1 text-center">
                        <span className="inline-block w-3 h-3 border border-black" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </>
  );
};

// =========================================================================
// 3. LABEL THERMAL A6 (100×150mm) — ADOPSI OnlineLabelA6PrintArea.tsx
// =========================================================================

interface InternalLabelA6PrintAreaProps {
  shipments: InternalRequestShipment[];
  qrMap: Record<string, string>;
  productCatalog?: ProductItem[];
  onClose?: () => void;
}

export const InternalLabelA6PrintArea: React.FC<InternalLabelA6PrintAreaProps> = ({
  shipments,
  qrMap,
  productCatalog = [],
  onClose,
}) => {
  if (!shipments || shipments.length === 0) return null;

  return (
    <>
      <style>{`
        @media print {
          @page {
            size: 100mm 150mm;
            margin: 0mm;
          }
          #internal-label-a6-print-area,
          #internal-label-a6-print-area * {
            visibility: visible !important;
          }
          #internal-label-a6-print-area {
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

      <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 bg-slate-900 text-white p-3 sm:p-4 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">
              Siap Cetak Label A6 ({shipments.length} Paket)
            </div>
            <div className="text-[10px] text-slate-300 truncate">
              Format thermal 100×150mm · QR <span className="font-mono">IRQ-...</span> terintegrasi Scan Packing &amp; Kurir
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl cursor-pointer"
              title="Tutup banner cetak"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div id="internal-label-a6-print-area" className="hidden print:block bg-white w-full text-black p-0 m-0">
        {shipments.map((s, oIdx) => {
          const qrDataUrl = qrMap[s.id] || qrMap[s.shipment_no] || '';
          const catLabel = String(s.category || 'endorsement').replace('_', ' ').toUpperCase();
          const courierLabel = String(s.courier_name || 'PENGIRIMAN').toUpperCase();
          const itemsForTable = (s.items || []).filter(
            (it) => it.item_status !== 'cancelled' && it.item_status !== 'sold_out'
          );
          const totalQty = itemsForTable.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
          const compactTable = itemsForTable.length > 5;
          const fullAddress = [s.recipient_address, s.recipient_city]
            .filter(Boolean)
            .filter((part, idx, arr) => idx === 0 || !arr[0].toLowerCase().includes(part.toLowerCase()))
            .join(', ');

          return (
            <div
              key={s.id || oIdx}
              className="page-break w-full h-[148mm] max-h-[148mm] box-border bg-white relative flex flex-col justify-between overflow-hidden"
              style={{
                pageBreakAfter: oIdx < shipments.length - 1 ? 'always' : 'auto',
                breakAfter: oIdx < shipments.length - 1 ? 'page' : 'auto',
                pageBreakInside: 'avoid',
                breakInside: 'avoid',
              }}
            >
              <div className="w-full h-full border-[2px] border-black flex flex-col bg-white box-border text-black overflow-hidden">
                <div className="flex flex-col shrink-0">
                  {/* Zone 1 */}
                  <div className="border-b-[2px] border-black px-3 py-2 bg-gray-50 flex justify-between items-center gap-2">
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
                      {s.daily_seq_no && (
                        <span className="border-[2px] border-black px-1.5 py-0.5 text-xs font-mono font-black leading-none shrink-0">
                          #{s.daily_seq_no}
                        </span>
                      )}
                      <span className="border border-black px-1.5 py-0.5 text-[8.5px] font-black uppercase tracking-wider leading-none shrink-0 bg-white">
                        {catLabel}
                      </span>
                    </div>
                    <div className="text-sm font-black tracking-wide uppercase leading-tight text-black text-right truncate max-w-[44%]">
                      {courierLabel}
                    </div>
                  </div>

                  {/* Zone 2 */}
                  <div className="flex border-b-[2px] border-black bg-white">
                    <div className="flex-1 flex flex-col border-r-[2px] border-black min-w-0">
                      <div className="p-2.5 border-b-[2px] border-black flex-1">
                        <div className="text-[10px] font-black uppercase text-gray-600 mb-0.5">
                          Kepada / Penerima:
                        </div>
                        <div className="text-[16px] font-black uppercase mb-0.5 leading-tight text-black break-words">
                          {s.recipient_name || '-'}
                        </div>
                        {s.social_handle && (
                          <div className="text-[10px] font-bold text-gray-700 leading-tight mb-0.5">
                            {s.social_handle}
                          </div>
                        )}
                        {s.recipient_phone && (
                          <div className="text-[13px] font-black font-mono text-black mb-1 leading-none">
                            {s.recipient_phone}
                          </div>
                        )}
                        <div className="text-[11.5px] font-bold leading-snug whitespace-pre-wrap text-black break-words">
                          {fullAddress || '-'}
                        </div>
                        {s.package_notes && (
                          <div className="mt-1.5 pt-1 border-t border-dashed border-gray-400">
                            <span className="text-[9.5px] font-black uppercase text-gray-600 mr-1">
                              NOTE:
                            </span>
                            <span className="text-[11px] font-bold text-black whitespace-pre-wrap break-words">
                              {s.package_notes}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="p-2 flex items-center justify-between gap-2 shrink-0 bg-white">
                        <div className="flex-1 min-w-0">
                          <div className="text-[8.5px] font-black uppercase text-gray-600 mb-0.5">
                            Dari / Pengirim:
                          </div>
                          <div className="text-[11px] font-black uppercase text-black leading-tight truncate">
                            {s.sender_name ? s.sender_name : `CHOCOCHIPS — ${catLabel}`}
                          </div>
                        </div>
                        {s.batch_id && (
                          <div className="px-2 border-l border-gray-300 max-w-[45%] min-w-0">
                            <div className="text-[8.5px] font-black uppercase text-gray-600 mb-0.5">
                              Batch:
                            </div>
                            <div className="text-[9.5px] font-bold font-mono text-gray-800 leading-tight truncate">
                              {s.batch_id}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="w-[108px] p-2 flex flex-col items-center justify-center shrink-0">
                      {qrDataUrl && (
                        <img
                          src={qrDataUrl}
                          alt="QR Code"
                          className="w-[74px] h-[74px] block object-contain mb-1.5"
                        />
                      )}
                      <div className="text-[9.5px] font-black text-center break-all text-black leading-tight font-mono">
                        {s.shipment_no}
                      </div>
                      {s.tracking_no && (
                        <div className="text-[8.5px] font-bold text-center break-all text-neutral-700 leading-tight mt-0.5 font-mono">
                          Resi: {s.tracking_no}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Zone 3 */}
                  <div className="border-b-[2px] border-black py-1 px-2 bg-gray-100 flex items-center justify-center text-center">
                    <div className="text-[8px] font-black text-black tracking-wide uppercase leading-tight">
                      PERHATIAN: JANGAN DITERIMA JIKA KONDISI PAKET RUSAK ATAU SEGEL TERBUKA &bull; MOHON DOKUMENTASIKAN UNBOXING PAKET
                    </div>
                  </div>
                </div>

                {/* Zone 4 */}
                <div className="p-2.5 bg-white flex-1 flex flex-col min-h-0 overflow-hidden">
                  <div className="text-[11px] font-black uppercase text-gray-700 border-b border-black pb-0.5 mb-1 flex justify-between items-center">
                    <span>ISI PRODUK PAKET</span>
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
                            const isCatalog = it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG';
                            const lookup = isCatalog
                              ? lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size)
                              : null;
                            const cleanName = lookup?.found ? lookup.nama_produk : it.nama_produk || it.sku || '-';
                            const size = lookup?.found ? lookup.size || '-' : it.size || '-';
                            return (
                              <tr key={`${s.id}-lbl-${itIdx}`} className="border-b border-dashed border-black">
                                <td className="py-0.5 align-top">{itIdx + 1}.</td>
                                <td className="py-0.5 align-top leading-tight pr-1">
                                  {cleanName}
                                  {!isCatalog && <span className="font-bold"> [NON-JUALAN]</span>}
                                </td>
                                <td className="py-0.5 align-top">{size}</td>
                                <td className="py-0.5 align-top font-mono break-all">
                                  {isCatalog ? it.sku : '-'}
                                </td>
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
