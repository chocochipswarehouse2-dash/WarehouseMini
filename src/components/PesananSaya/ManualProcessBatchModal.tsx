import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Printer,
  Send,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Calendar,
  MapPin,
  ChevronDown,
  ChevronRight,
  Store,
  RefreshCw,
} from 'lucide-react';
import { ManualShipmentOrder, ProductItem } from '../../types';
import { lookupProductBySku } from '../../utils/productLookup';
import {
  ManualPlannedCourierBlock,
  ManualPlannedOrderWithSeq,
  ManualSkuAvailabilityInfo,
  buildManualPlannedCourierBlocks,
  commitManualBatchPicking,
  generateManualPickingWaMessage,
  getManualDefaultSeqDate,
  sortManualPickingItemsByLocation,
  isMarketplaceFulfillmentItem,
} from '../../services/gasManualShipment';

import {
  deltaSyncLiveStockForSkus,
  getChannelStockSyncTimestamp,
  StockDeltaChange,
} from '../../services/pickingZoneAndAuditService';

interface ManualProcessBatchModalProps {
  selectedOrders: ManualShipmentOrder[];
  allOrders: ManualShipmentOrder[];
  stockMap: Map<string, ManualSkuAvailabilityInfo>;
  productCatalog: ProductItem[];
  actor: string;
  onClose: () => void;
  onPrintChecklist: (
    plannedOrders: ManualPlannedOrderWithSeq[],
    seqDate: string,
    stockMapOverride?: Map<string, ManualSkuAvailabilityInfo>
  ) => void;
  onPrintPickingSj: (
    blocks: ManualPlannedCourierBlock[],
    invoiceMap?: Map<string, string>,
    stockMapOverride?: Map<string, ManualSkuAvailabilityInfo>
  ) => void;
  onCommitted: (updatedOrders: ManualShipmentOrder[]) => void;
  onStockMapUpdated?: (nextStockMap: Map<string, ManualSkuAvailabilityInfo>) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const ManualProcessBatchModal: React.FC<ManualProcessBatchModalProps> = ({
  selectedOrders,
  allOrders,
  stockMap,
  productCatalog,
  actor,
  onClose,
  onPrintChecklist,
  onPrintPickingSj,
  onCommitted,
  onStockMapUpdated,
  onShowToast,
}) => {
  const dateDefaults = useMemo(() => getManualDefaultSeqDate('19:00'), []);
  const [seqDate, setSeqDate] = useState<string>(dateDefaults.recommendedDate);
  const [pickingChannel, setPickingChannel] = useState<'app' | 'wa' | 'print'>('app');
  const [alsoSendWaFromApp, setAlsoSendWaFromApp] = useState<boolean>(false);
  const [checklistPrinted, setChecklistPrinted] = useState<boolean>(false);
  const [showUnprintedConfirm, setShowUnprintedConfirm] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [copiedBlockKey, setCopiedBlockKey] = useState<string>('');
  const [expandedBlock, setExpandedBlock] = useState<string>('');
  const [liveStockMap, setLiveStockMap] = useState<Map<string, ManualSkuAvailabilityInfo>>(
    () => new Map(stockMap)
  );
  const [lastStockSyncIso, setLastStockSyncIso] = useState<string | null>(
    () => getChannelStockSyncTimestamp('manual')
  );
  const [deltaSyncing, setDeltaSyncing] = useState<boolean>(false);
  const [deltaChanges, setDeltaChanges] = useState<StockDeltaChange[]>([]);

  useEffect(() => {
    if (stockMap.size === 0) return;
    setLiveStockMap((prev) => {
      let changed = false;
      const next = new Map(prev);
      stockMap.forEach((val, key) => {
        const cur = next.get(key);
        if (
          !cur ||
          cur.primaryLokasi !== val.primaryLokasi ||
          cur.warehouseTotalQty !== val.warehouseTotalQty ||
          cur.locations.length !== val.locations.length
        ) {
          next.set(key, val);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
    const latestIso = getChannelStockSyncTimestamp('manual');
    if (latestIso) {
      setLastStockSyncIso((prevIso) => (prevIso === latestIso ? prevIso : latestIso));
    }
  }, [stockMap]);

  const plan = useMemo(
    () => buildManualPlannedCourierBlocks(selectedOrders, allOrders, seqDate, productCatalog),
    [selectedOrders, allOrders, seqDate, productCatalog]
  );

  const batchSkus = useMemo(() => {
    const s = new Set<string>();
    for (const block of plan.blocks) {
      for (const it of block.pickingItems) {
        if (it.sku) s.add(String(it.sku).trim().toUpperCase());
      }
    }
    for (const entry of plan.plannedOrders) {
      for (const it of entry.order.items || []) {
        if (it.item_status === 'sold_out' || it.item_status === 'cancelled') continue;
        if (!isMarketplaceFulfillmentItem(it)) continue;
        const clean = String(it.sku || '').trim().toUpperCase();
        if (clean && clean !== 'NON-SKU' && clean !== 'ALTER-REPAIR') s.add(clean);
      }
    }
    return Array.from(s);
  }, [plan.blocks, plan.plannedOrders]);

  const formatSyncTime = (iso?: string | null) => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return '-';
    }
  };

  const runDeltaLocationSync = async (silentIfNoChange = false) => {
    if (batchSkus.length === 0) return { stockMap: liveStockMap, changes: [] as StockDeltaChange[] };
    setDeltaSyncing(true);
    try {
      const res = await deltaSyncLiveStockForSkus<ManualSkuAvailabilityInfo>({
        skus: batchSkus,
        currentStockMap: liveStockMap,
        sinceIso: lastStockSyncIso,
        channelKey: 'manual',
      });
      setLiveStockMap(res.stockMap);
      setLastStockSyncIso(res.checkedAtIso);
      if (res.changes.length > 0) {
        setDeltaChanges(res.changes);
      }
      if (res.changes.length > 0 || res.mutatedSkuCount > 0) {
        onStockMapUpdated?.(res.stockMap);
      }
      if (!silentIfNoChange) {
        if (res.changes.length > 0) {
          const preview = res.changes
            .slice(0, 3)
            .map((c) => `${c.sku} (${c.prevPrimaryLokasi}→${c.nextPrimaryLokasi})`)
            .join(', ');
          onShowToast(
            `Delta Update selesai: ${res.changes.length} SKU berubah lokasi/stok (${preview}${res.changes.length > 3 ? `, +${res.changes.length - 3}` : ''}).`,
            'info'
          );
        } else {
          onShowToast('Delta Update: seluruh lokasi & stok SKU batch ini masih terkini.', 'success');
        }
      }
      return { stockMap: res.stockMap, changes: res.changes };
    } catch {
      return { stockMap: liveStockMap, changes: [] as StockDeltaChange[] };
    } finally {
      setDeltaSyncing(false);
    }
  };

  const shortageSkus = useMemo(() => {
    const list: Array<{
      sku: string;
      nama_produk: string;
      size: string;
      req: number;
      whQty: number;
      storeStocks: Array<{ store: string; qty: number }>;
    }> = [];
    const seen = new Set<string>();
    for (const block of plan.blocks) {
      for (const it of block.pickingItems) {
        if (seen.has(it.sku)) continue;
        const avail = liveStockMap.get(it.sku);
        const whQty = avail?.warehouseTotalQty ?? 0;
        if (whQty < it.qty_req) {
          seen.add(it.sku);
          const master = lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size);
          list.push({
            sku: it.sku,
            nama_produk: master.nama_produk || it.nama_produk,
            size: master.size && master.size !== '-' ? master.size : it.size || '-',
            req: it.qty_req,
            whQty,
            storeStocks: avail?.storeStocks || [],
          });
        }
      }
    }
    return list;
  }, [plan.blocks, liveStockMap, productCatalog]);

  const storeFulfilledCount = useMemo(() => {
    let count = 0;
    for (const entry of plan.plannedOrders) {
      for (const it of entry.order.items || []) {
        if (it.item_status === 'sold_out' || it.item_status === 'cancelled') continue;
        if (!isMarketplaceFulfillmentItem(it)) count += Number(it.qty) || 1;
      }
    }
    return count;
  }, [plan.plannedOrders]);

  const totalWarehousePickQty = useMemo(
    () => plan.blocks.reduce((sum, b) => sum + b.totalPickQty, 0),
    [plan.blocks]
  );

  const handlePrintChecklistClick = async () => {
    if (deltaSyncing || submitting) return;
    setShowUnprintedConfirm(false);
    const deltaRes = await runDeltaLocationSync(true);
    setChecklistPrinted(true);
    onPrintChecklist(plan.plannedOrders, seqDate, deltaRes.stockMap);
  };

  const handleCopyWaBlock = (block: ManualPlannedCourierBlock) => {
    const text = generateManualPickingWaMessage(block, liveStockMap);
    navigator.clipboard.writeText(text);
    setCopiedBlockKey(block.batchNoSj);
    setTimeout(() => setCopiedBlockKey(''), 2000);
    onShowToast(`Teks WA ${block.label} disalin ke clipboard`, 'info');
  };

  const executeCommitAndSendPicking = async () => {
    if (submitting || plan.blocks.length === 0) return;
    setSubmitting(true);
    setShowUnprintedConfirm(false);
    try {
      // Pass 2 Auto Delta Update tepat sebelum Kunci & Kirim/Cetak
      const deltaRes = await runDeltaLocationSync(true);
      const freshStockMap = deltaRes.stockMap;
      if (deltaRes.changes.length > 0) {
        const preview = deltaRes.changes
          .slice(0, 2)
          .map((c) => `${c.sku}: ${c.prevPrimaryLokasi}→${c.nextPrimaryLokasi}`)
          .join(', ');
        onShowToast(
          `Delta Update otomatis: ${deltaRes.changes.length} SKU diperbarui lokasinya sebelum kirim (${preview}${deltaRes.changes.length > 2 ? `, +${deltaRes.changes.length - 2}` : ''}).`,
          'info'
        );
      }

      const shouldSendWa =
        pickingChannel === 'wa' || (pickingChannel === 'app' && alsoSendWaFromApp);

      const res = await commitManualBatchPicking({
        blocks: plan.blocks,
        stockMap: freshStockMap,
        actor,
        sendWaFonnte: shouldSendWa,
      });

      const invMap = new Map<string, string>();
      for (const cb of res.createdBatches) {
        if (cb.invoicePicking) invMap.set(cb.batchNoSj, cb.invoicePicking);
      }

      onCommitted(res.updatedOrders);

      if (pickingChannel === 'print') {
        const blocksWithWarehouseItems = plan.blocks.filter((b) => b.pickingItems.length > 0);
        if (blocksWithWarehouseItems.length > 0) {
          onPrintPickingSj(blocksWithWarehouseItems, invMap, freshStockMap);
        } else {
          onShowToast(
            'Batch berhasil diproses. Seluruh item pada batch ini berasal dari Store (tidak ada SJ Picking Rak Gudang).',
            'info'
          );
        }
      }

      const allDiproses = res.updatedOrders.every(
        (o) => o.status === 'diproses' || o.status === 'dikirim' || o.status === 'selesai'
      );
      const anyReused = res.createdBatches.some((b) => b.alreadyExistedInApp);
      const waFailed = res.createdBatches.find((b) => shouldSendWa && !b.waSent && b.waError);
      if (waFailed) {
        onShowToast(
          `Batch #${plan.seqStart}–#${plan.seqEnd} terkirim ke Tugas Picking, namun WA gagal: ${waFailed.waError}`,
          'warning'
        );
      } else if (allDiproses) {
        onShowToast(
          `Berhasil memproses ${plan.plannedOrders.length} pesanan (#${plan.seqStart}–#${plan.seqEnd}) ke Diproses${anyReused ? ' (Tugas App existing dipakai ulang aman)' : ''}`,
          'success'
        );
      } else {
        onShowToast(
          `Batch #${plan.seqStart}–#${plan.seqEnd} terkunci & Tugas Picking terkirim${anyReused ? ' (existing dipakai ulang)' : ''}. Cetak Label A6 agar pindah ke Diproses.`,
          'success'
        );
      }
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memproses batch Manual Shipment', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCommitAndSendPicking = () => {
    if (submitting || plan.blocks.length === 0) return;
    if (!checklistPrinted) {
      setShowUnprintedConfirm(true);
      return;
    }
    void executeCommitAndSendPicking();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Proses Batch, Ceklis Admin &amp; Tugas Picking
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {plan.plannedOrders.length} pesanan dipilih · Nomor urut harian{' '}
              <b className="font-mono text-indigo-600 dark:text-indigo-400">
                #{plan.seqStart} – #{plan.seqEnd}
              </b>{' '}
              · {plan.blocks.length} blok ekspedisi ({totalWarehousePickQty} pcs Gudang)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {/* Pilihan Tanggal Urutan Harian */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <div>
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  Tanggal Urutan Harian (#1, #2, ...)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {dateDefaults.isAfterClosing
                    ? 'Sudah lewat jam 19:00 — direkomendasikan memakai urutan Besok mulai #1.'
                    : 'Melanjutkan nomor urut terakhir pada tanggal yang dipilih.'}
                </div>
              </div>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setSeqDate(dateDefaults.todayStr)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                  seqDate === dateDefaults.todayStr
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Hari Ini ({dateDefaults.todayStr.slice(5)})
              </button>
              <button
                type="button"
                onClick={() => setSeqDate(dateDefaults.tomorrowStr)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                  seqDate === dateDefaults.tomorrowStr
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Besok ({dateDefaults.tomorrowStr.slice(5)})
              </button>
            </div>
          </div>

          {/* Pass 2 Delta Update Bar */}
          {batchSkus.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>
                    Lokasi rak terakhir disinkronkan <b className="font-mono text-slate-900 dark:text-white">{formatSyncTime(lastStockSyncIso)}</b> ·{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      Delta Update otomatis berjalan tepat saat Kunci &amp; Kirim/Cetak.
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={deltaSyncing || submitting}
                  onClick={() => void runDeltaLocationSync(false)}
                  className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${deltaSyncing ? 'animate-spin' : ''}`} />
                  {deltaSyncing ? 'Cek Delta...' : 'Delta Update Lokasi'}
                </button>
              </div>
              {deltaChanges.length > 0 && (
                <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5 text-[10.5px]">
                  <span className="font-bold text-indigo-700 dark:text-indigo-300">
                    Perubahan terbaru ({deltaChanges.length} SKU):
                  </span>
                  {deltaChanges.slice(0, 6).map((c) => (
                    <span
                      key={c.sku}
                      className={`px-1.5 py-0.5 rounded font-mono font-bold border ${
                        c.changeType === 'BECAME_EMPTY'
                          ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-300 dark:border-rose-800'
                          : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                      }`}
                    >
                      {c.sku}: {c.prevPrimaryLokasi}→{c.nextQty === 0 ? 'KOSONG' : c.nextPrimaryLokasi} [{c.nextQty}]
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {selectedOrders.some((o) => o.batch_id || o.picking_invoice) && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/30 p-3 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-[11px] text-emerald-900 dark:text-emerald-200">
                <b>Pencegahan Kirim 2x Aktif:</b> Sebagian/seluruh pesanan sudah memiliki penanda Batch atau Tugas Picking di App. Sistem otomatis menggunakan ulang Tugas Picking yang sudah ada tanpa membuat duplikat.
              </div>
            </div>
          )}

          {/* Info Pemisahan Item Gudang vs Store */}
          {storeFulfilledCount > 0 && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 dark:border-indigo-800 dark:bg-indigo-950/30 p-3 flex items-start gap-2.5">
              <Store className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <div className="text-[11px] text-indigo-900 dark:text-indigo-200">
                <b>Pemisahan Item Gudang &amp; Store:</b> Terdapat <b>{storeFulfilledCount} pcs</b> produk fulfillment
                Store Cabang. Item Store tetap tercetak lengkap di <b>Lembar Ceklis Admin A4</b> untuk verifikasi QC,
                sedangkan <b>Tugas Picking &amp; SJ Picking ber-QR #OUT</b> hanya memuat{' '}
                <b>{totalWarehousePickQty} pcs</b> item rak Gudang/Marketplace.
              </div>
            </div>
          )}

          {/* Peringatan Stok Gudang Kosong / Kurang */}
          {shortageSkus.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/40 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {shortageSkus.length} SKU Gudang memiliki stok rak fisik kurang dari kebutuhan batch
                </span>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                {shortageSkus.map((s) => (
                  <div
                    key={s.sku}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white/80 dark:bg-slate-900/70 px-2.5 py-1 rounded-lg border border-amber-200/80 dark:border-amber-800/60"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{s.sku}</span>
                      {s.size && s.size !== '-' && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                          Size {s.size}
                        </span>
                      )}
                      <span className="text-slate-600 dark:text-slate-300">— {s.nama_produk}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        Butuh {s.req} · Gudang {s.whQty}
                      </span>
                      {s.storeStocks.length > 0 && (
                        <span className="font-mono font-bold text-[10.5px] px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400">
                          Store: {s.storeStocks.map((st) => `${st.store}[${st.qty}]`).join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Langkah 1: Lembar Ceklis Admin */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-white">
                  1. Lembar Ceklis Admin (Urut Nomor Pesanan #{plan.seqStart}–#{plan.seqEnd})
                </span>
                {checklistPrinted && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Sudah dicetak
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Berisi daftar pesanan berurutan (#1, #2, ...) lengkap dengan item Gudang, Store &amp; Alterasi untuk
                pegangan Admin &amp; QC meja packing.
              </div>
            </div>
            <button
              type="button"
              disabled={deltaSyncing || submitting}
              onClick={() => void handlePrintChecklistClick()}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{checklistPrinted ? 'Cetak Ulang Ceklis A4' : 'Cetak Lembar Ceklis A4'}</span>
            </button>
          </div>

          {/* Langkah 2: Metode Kirim Tugas Picking */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
            <div>
              <div className="font-bold text-slate-900 dark:text-white">
                2. Kirim Tugas Picking (1 Blok Ekspedisi = 1 Tugas Picking per Lokasi Rak)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Semua metode otomatis mendaftarkan batch ke menu <b>Tugas Picking</b> (QR{' '}
                <span className="font-mono">#OUT</span>) agar status <span className="font-mono">Picked</span> tetap
                tersinkron live. Cetak fisik SJ Picking A4 bersifat opsional.
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPickingChannel('app')}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  pickingChannel === 'app'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>App Tugas Picking</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Kirim langsung ke HP picker di menu Tugas Picking (paperless, tanpa cetak kertas SJ).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPickingChannel('wa')}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  pickingChannel === 'wa'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <Send className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Grup WA + App</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Kirim daftar rak via Fonnte ke Grup WA Gudang sekaligus masuk ke App Tugas Picking.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPickingChannel('print')}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  pickingChannel === 'print'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <Printer className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Print SJ + App</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Cetak kertas SJ Picking A4 ber-QR <span className="font-mono">#OUT</span> sekaligus masuk ke App.
                </p>
              </button>
            </div>

            {pickingChannel === 'app' && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoSendWaFromApp}
                  onChange={(e) => setAlsoSendWaFromApp(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Sekaligus kirim pengumuman tugas ke Grup WA Gudang (Fonnte)</span>
              </label>
            )}
          </div>

          {/* Preview Blok Ekspedisi */}
          <div className="space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Rincian Blok Ekspedisi ({plan.blocks.length} Tugas Picking)
            </div>
            {plan.blocks.map((block) => {
              const isOpen = expandedBlock === block.batchNoSj;
              const sortedPick = sortManualPickingItemsByLocation(
                block.pickingItems,
                (it) => liveStockMap.get(it.sku)?.primaryLokasi || '-'
              );

              return (
                <div
                  key={block.batchNoSj}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedBlock(isOpen ? '' : block.batchNoSj)}
                      className="flex items-center gap-2 text-left"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            {block.label}
                          </span>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                            #{block.seqStart} – #{block.seqEnd}
                          </span>
                          <span className="font-mono text-[10.5px] text-slate-500">
                            {block.batchNoSj}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {block.totalOrders} pesanan · {block.pickingItems.length} SKU Gudang · {block.totalPickQty} pcs
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyWaBlock(block)}
                      className="py-1 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 flex items-center gap-1"
                    >
                      {copiedBlockKey === block.batchNoSj ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" /> Disalin
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Salin WA
                        </>
                      )}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="p-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
                      {sortedPick.length === 0 ? (
                        <div className="py-2 text-[11px] text-slate-500 dark:text-slate-400">
                          Seluruh produk pada blok ini dipenuhi dari Store Cabang (tidak ada pengambilan rak Gudang).
                        </div>
                      ) : (
                        sortedPick.map((it) => {
                          const avail = liveStockMap.get(it.sku);
                          const lok = avail?.primaryLokasi || '-';
                          const whQty = avail?.warehouseTotalQty ?? 0;
                          return (
                            <div
                              key={it.sku}
                              className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <span
                                  className={`inline-flex items-center gap-1 font-mono font-bold px-1.5 py-0.5 rounded mr-1.5 ${
                                    whQty <= 0 || !lok || lok === '-' || lok.toUpperCase() === 'KOSONG'
                                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  <MapPin
                                    className={`w-3 h-3 ${
                                      whQty <= 0 || !lok || lok === '-' || lok.toUpperCase() === 'KOSONG'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-indigo-600'
                                    }`}
                                  />
                                  {whQty <= 0 || !lok || lok === '-' ? 'Kosong [0]' : `${lok} [${whQty}]`}
                                </span>
                                <span className="font-mono font-bold text-slate-900 dark:text-white">
                                  {it.sku}
                                </span>{' '}
                                <span className="text-slate-600 dark:text-slate-300">
                                  — {it.nama_produk} ({it.size})
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono text-[10.5px] text-slate-500">
                                  [{it.orderSeqNos.map((n) => `#${n}`).join(', ')}]
                                </span>
                                <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                                  ×{it.qty_req}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Guard Konfirmasi bila Lembar Ceklis Admin belum dicetak */}
        {showUnprintedConfirm && (
          <div className="mx-4 sm:mx-5 mb-2 p-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/60 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Lembar Ceklis Admin A4 belum dicetak</div>
                <div className="text-[11px]">
                  Disarankan mencetak Lembar Ceklis (#{plan.seqStart}–#{plan.seqEnd}) terlebih dahulu sebelum mengirim
                  tugas picking. Anda juga tetap bisa mencetak ulang dari tab <b>Diproses</b>.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintChecklistClick}
                className="py-1.5 px-2.5 rounded-lg border border-amber-400 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 font-bold text-[11px] flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak Ceklis Dulu
              </button>
              <button
                type="button"
                onClick={() => void executeCommitAndSendPicking()}
                disabled={submitting}
                className="py-1.5 px-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-[11px]"
              >
                Tetap Lanjut Tanpa Cetak
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
          >
            Batal
          </button>

          <button
            type="button"
            onClick={handleCommitAndSendPicking}
            disabled={submitting || plan.blocks.length === 0}
            className="py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {submitting
                ? 'Memproses Batch...'
                : pickingChannel === 'print'
                  ? `Kunci #${plan.seqStart}–#${plan.seqEnd}, Kirim App & Print SJ`
                  : pickingChannel === 'wa'
                    ? `Kunci #${plan.seqStart}–#${plan.seqEnd}, Kirim WA & App`
                    : `Kunci #${plan.seqStart}–#${plan.seqEnd} & Kirim ke Tugas Picking`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
