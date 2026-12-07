import React from 'react';
import { ProductItem } from '../../../types';
import {
  CourierGroup,
  OnlineFulfilmentSetup,
  PlannedOrderWithSeq,
  SkuAvailabilityInfo,
  resolveDisplayStoreStocksForItem,
} from '../../../services/onlineFulfilmentService';
import { isKosongOrEmptyLocation } from '../../../services/pickingZoneAndAuditService';
import { getCourierPrintColorStyle } from '../../../utils/printSessionGuard';

export interface OnlineChecklistPrintBlock {
  key: string;
  label: string;
  courierGroup?: CourierGroup;
  list: PlannedOrderWithSeq[];
}

interface OnlineChecklistA4PrintViewProps {
  platformTitle: string;
  blocks: OnlineChecklistPrintBlock[];
  seqDate: string;
  stockMap: Map<string, SkuAvailabilityInfo>;
  setup: OnlineFulfilmentSetup;
  productCatalog: ProductItem[];
}

export const OnlineChecklistA4PrintView: React.FC<OnlineChecklistA4PrintViewProps> = ({
  platformTitle,
  blocks,
  seqDate,
  stockMap,
  setup,
  productCatalog,
}) => {
  const printedAtStr = new Date().toLocaleString('id-ID');

  return (
    <div className="hidden print:block bg-white text-black wms-a4-print-root">
      {blocks.map((blk, bIdx) => {
        const headerCourierStyle = getCourierPrintColorStyle(blk.courierGroup, blk.label);
        return (
          <div key={blk.key} className={bIdx > 0 ? 'wms-print-page-break' : ''}>
            <table className="w-full border-collapse text-[9px]">
              <thead>
                {/* Baris 1 THEAD: Judul dokumen & metadata — berulang otomatis di setiap halaman cetak */}
                <tr>
                  <th
                    colSpan={9}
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
                          LEMBAR CEKLIS ADMIN {platformTitle} —{' '}
                          <span style={headerCourierStyle}>{blk.label.toUpperCase()}</span>
                        </h1>
                        <div className="text-[9.5px] mt-0.5 text-black font-normal">
                          Tanggal Urutan: <b>{seqDate}</b> · No:{' '}
                          <b>
                            #{blk.list[0]?.seqNo ?? '-'} – #{blk.list[blk.list.length - 1]?.seqNo ?? '-'}
                          </b>{' '}
                          ({blk.list.length} pesanan) · Dicetak: {printedAtStr}
                        </div>
                      </div>
                      <div className="text-right text-[9.5px] font-mono font-semibold shrink-0 pt-0.5">
                        Admin Ceklis: _______________
                      </div>
                    </div>
                  </th>
                </tr>
                {/* Baris 2 THEAD: Header kolom terpisah Ekspedisi vs No. Pesanan & Resi */}
                <tr
                  style={{
                    backgroundColor: '#e5e7eb',
                    WebkitPrintColorAdjust: 'exact',
                    printColorAdjust: 'exact',
                  }}
                >
                  <th className="border border-black p-1 w-[4.5%] text-center font-bold">No</th>
                  <th className="border border-black p-1 w-[11.5%] text-left font-bold">Ekspedisi</th>
                  <th className="border border-black p-1 w-[15.5%] text-left font-bold">No. Pesanan &amp; Resi</th>
                  <th className="border border-black p-1 w-[11%] text-left font-bold">Penerima</th>
                  <th className="border border-black p-1 w-[14%] text-left font-bold">SKU</th>
                  <th className="border border-black p-1 w-[9.5%] text-center font-bold">Lokasi</th>
                  <th className="border border-black p-1 w-[24%] text-left font-bold">Nama Produk</th>
                  <th className="border border-black p-1 w-[4.5%] text-center font-bold">Qty</th>
                  <th className="border border-black p-1 w-[5.5%] text-center font-bold">Ceklis</th>
                </tr>
              </thead>

              {blk.list.map(({ order, seqNo }, orderIdx) => {
                const courierStyle = getCourierPrintColorStyle(order.courier_group, order.courier_name);
                const safeItems =
                  order.items && order.items.length > 0
                    ? order.items
                    : ([{ sku: '-', nama_produk: '-', size: '-', qty: 1, item_type: 'sale' }] as any[]);
                const itemCount = safeItems.length;
                const hasMoreOrders = orderIdx < blk.list.length - 1;
                return (
                  <tbody
                    key={order.id}
                    className={itemCount <= 8 ? 'wms-order-keep-together' : undefined}
                  >
                    {safeItems.map((it, itemIdx) => {
                      const cleanSku = String(it.sku || '').trim().toUpperCase();
                      const avail = stockMap.get(cleanSku);
                      const lok =
                        it.item_type === 'packaging'
                          ? '-'
                          : avail?.primaryLokasi && avail.primaryLokasi !== '-'
                            ? avail.primaryLokasi
                            : it.lokasi || '-';
                      const resolvedStores = resolveDisplayStoreStocksForItem({
                        sku: cleanSku,
                        itemType: it.item_type,
                        reqQty: Number(it.qty) || 1,
                        avail,
                        lokasiLabel: lok,
                        setup,
                        productCatalog,
                      });
                      const storeFallback =
                        resolvedStores.length > 0
                          ? resolvedStores.map((s) => `${s.store} [${s.qty}]`).join(', ')
                          : '';
                      const isEmptyOrShort =
                        it.item_type !== 'packaging' &&
                        (isKosongOrEmptyLocation(lok) || (avail && avail.warehouseTotalQty === 0));
                      const innerTopBorder =
                        itemIdx > 0 ? 'border-t border-t-slate-400' : 'border-t border-t-black';
                      const innerBottomBorder =
                        itemIdx < itemCount - 1 ? 'border-b border-b-slate-400' : 'border-b border-b-black';

                      return (
                        <tr key={`${order.id}-${itemIdx}`}>
                          {itemIdx === 0 && (
                            <>
                              <td
                                rowSpan={itemCount}
                                className="border border-black p-1 text-center align-top font-black text-[11px]"
                              >
                                #{seqNo}
                              </td>
                              <td
                                rowSpan={itemCount}
                                className="border border-black p-1 align-top text-[8.5px] leading-snug break-words"
                              >
                                <span style={courierStyle}>{order.courier_name || blk.label}</span>
                              </td>
                              <td
                                rowSpan={itemCount}
                                className="border border-black p-1 align-top font-mono"
                              >
                                <div className="font-bold text-[9px] leading-tight break-all">
                                  {order.order_no}
                                </div>
                                {order.tracking_no && (
                                  <div className="text-[8px] text-slate-700 leading-tight mt-0.5 break-all">
                                    {order.tracking_no}
                                  </div>
                                )}
                              </td>
                              <td
                                rowSpan={itemCount}
                                className="border border-black p-1 align-top text-[8.5px] leading-snug break-words"
                              >
                                {order.recipient_name || order.buyer_username || '-'}
                              </td>
                            </>
                          )}
                          <td
                            className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 align-top font-mono font-bold text-[8.5px] break-all`}
                          >
                            {it.sku}
                          </td>
                          <td
                            className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 align-top text-center font-mono font-bold bg-gray-50`}
                          >
                            <div
                              style={
                                isEmptyOrShort
                                  ? {
                                      color: '#dc2626',
                                      fontWeight: 700,
                                      WebkitPrintColorAdjust: 'exact',
                                      printColorAdjust: 'exact',
                                    }
                                  : undefined
                              }
                            >
                              {it.item_type !== 'packaging' && isKosongOrEmptyLocation(lok) ? 'KOSONG' : lok}
                            </div>
                            {storeFallback && (
                              <div
                                className="text-[7.5px] font-bold leading-tight mt-0.5 border-t border-dashed border-gray-400 pt-0.5"
                                style={{
                                  color: '#dc2626',
                                  fontWeight: 700,
                                  WebkitPrintColorAdjust: 'exact',
                                  printColorAdjust: 'exact',
                                }}
                              >
                                Store: {storeFallback}
                              </div>
                            )}
                          </td>
                          <td
                            className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 align-top text-[8.5px] leading-snug`}
                          >
                            {it.nama_produk}
                            {it.size && it.size !== '-' ? ` (${it.size})` : ''}
                            {it.item_type === 'gift'
                              ? ' [HADIAH]'
                              : it.item_type === 'packaging'
                                ? ' [KEMASAN]'
                                : ''}
                          </td>
                          <td
                            className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 align-top text-center font-bold`}
                          >
                            {it.qty}
                          </td>
                          <td
                            className={`border-x border-black ${innerTopBorder} ${innerBottomBorder} p-1 align-middle text-center`}
                          >
                            ☐
                          </td>
                        </tr>
                      );
                    })}
                    {hasMoreOrders && (
                      <tr>
                        <td
                          colSpan={9}
                          style={{
                            height: '5px',
                            padding: 0,
                            backgroundColor: '#e2e8f0',
                            borderTop: '1px solid #000000',
                            borderBottom: '1px solid #000000',
                            borderLeft: '1px solid #000000',
                            borderRight: '1px solid #000000',
                            WebkitPrintColorAdjust: 'exact',
                            printColorAdjust: 'exact',
                          }}
                        />
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </table>
          </div>
        );
      })}
    </div>
  );
};
