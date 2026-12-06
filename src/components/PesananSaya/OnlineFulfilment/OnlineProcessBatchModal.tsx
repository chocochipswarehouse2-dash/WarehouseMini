import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Printer,
  Smartphone,
  MessageSquare,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  ArrowRight,
  MapPin,
  Tag,
} from 'lucide-react';
import {
  OnlineOrder,
  OnlineMarketplace,
  OnlineFulfilmentSetup,
  SkuAvailabilityInfo,
  PlannedCourierBlock,
  PlannedOrderWithSeq,
  CourierGroup,
  getDefaultSeqDate,
  buildPlannedCourierBlocks,
  generateOnlinePickingWaMessage,
  commitOnlineBatchPicking,
  sortPickingItemsByLocationPriority,
  fetchServerSeqAndBatchState,
  fetchServerOrdersStatusByIds,
} from '../../../services/onlineFulfilmentService';
import { getFonnteConfig } from '../../../services/whatsapp';

interface OnlineProcessBatchModalProps {
  selectedOrders: OnlineOrder[];
  allOrders: OnlineOrder[];
  setup: OnlineFulfilmentSetup;
  stockMap: Map<string, SkuAvailabilityInfo>;
  loadingStock: boolean;
  actor: string;
  marketplace?: OnlineMarketplace;
  onClose: () => void;
  onPrintChecklist: (plannedOrders: PlannedOrderWithSeq[], seqDate: string) => void;
  onPrintLabelA6?: (plannedOrders: PlannedOrderWithSeq[]) => void;
  onPrintPickingSj: (
    blocks: PlannedCourierBlock[],
    stockMap: Map<string, SkuAvailabilityInfo>,
    invoiceMap?: Map<string, string>
  ) => void;
  onCompleted: (result: {
    updatedOrders: OnlineOrder[];
    createdBatches: Array<{
      batchNoSj: string;
      courierGroup: CourierGroup;
      seqStart: number;
      seqEnd: number;
      invoicePicking?: string;
      waText: string;
      waSent: boolean;
      waError?: string;
    }>;
    channel: PickingChannel;
  }) => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export type PickingChannel = 'app' | 'wa' | 'print';

const BLOCK_ACCENT: Record<CourierGroup, string> = {
  INSTAN: 'border-l-4 border-l-rose-500',
  SAMEDAY: 'border-l-4 border-l-amber-500',
  JNE: 'border-l-4 border-l-blue-500',
  SPX_STANDARD: 'border-l-4 border-l-orange-500',
  LAINNYA: 'border-l-4 border-l-slate-400',
};

export const OnlineProcessBatchModal: React.FC<OnlineProcessBatchModalProps> = ({
  selectedOrders,
  allOrders,
  setup,
  stockMap,
  loadingStock,
  actor,
  marketplace = 'shopee',
  onClose,
  onPrintChecklist,
  onPrintLabelA6,
  onPrintPickingSj,
  onCompleted,
  onShowToast,
}) => {
  const dateDefaults = useMemo(() => getDefaultSeqDate(setup.closingHour), [setup.closingHour]);
  const [seqDate, setSeqDate] = useState<string>(dateDefaults.recommendedDate);
  const [channel, setChannel] = useState<PickingChannel>('app');
  const [alsoSendWa, setAlsoSendWa] = useState<boolean>(false);
  const [checklistPrinted, setChecklistPrinted] = useState<boolean>(false);
  const [showChecklistWarning, setShowChecklistWarning] = useState<boolean>(false);
  const [expandedBlock, setExpandedBlock] = useState<string | null>(null);
  const [copiedBatch, setCopiedBatch] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [syncingServerPreview, setSyncingServerPreview] = useState<boolean>(false);
  const [serverSeqOverride, setServerSeqOverride] = useState<{
    seqStartOverride?: number;
    batchIndexStartOverride?: number;
  } | null>(null);
  const [alreadyClaimedByOther, setAlreadyClaimedByOther] = useState<OnlineOrder[]>([]);

  const fonnteCfg = useMemo(() => getFonnteConfig(), []);

  // Cek urutan nomor terbaru & status aktual pesanan langsung ke server (~300B + status target)
  // agar nomor # yang tampil & dicetak di Ceklis selalu sinkron lintas admin.
  useEffect(() => {
    let cancelled = false;
    const ids = selectedOrders.map((o) => o.id).filter(Boolean);
    if (ids.length === 0) return;

    setSyncingServerPreview(true);
    Promise.all([
      fetchServerSeqAndBatchState(marketplace, seqDate),
      fetchServerOrdersStatusByIds(ids, marketplace).catch(() => new Map<string, OnlineOrder>()),
    ])
      .then(([seqInfo, statusMap]) => {
        if (cancelled) return;
        if (seqInfo.fromServer) {
          setServerSeqOverride({
            seqStartOverride: seqInfo.maxSeq + 1,
            batchIndexStartOverride: seqInfo.nextBatchIdx,
          });
        } else {
          setServerSeqOverride(null);
        }
        const claimedList: OnlineOrder[] = [];
        for (const ord of selectedOrders) {
          const live = statusMap.get(ord.id);
          if (
            live &&
            (live.wms_status !== 'new' ||
              Boolean(String(live.batch_id || '').trim()) ||
              (typeof live.daily_seq_no === 'number' && live.daily_seq_no > 0))
          ) {
            claimedList.push(live);
          }
        }
        setAlreadyClaimedByOther(claimedList);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSyncingServerPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [marketplace, seqDate, selectedOrders]);

  const effectiveSelectedOrders = useMemo(() => {
    if (alreadyClaimedByOther.length === 0) return selectedOrders;
    const claimedIdSet = new Set(alreadyClaimedByOther.map((o) => o.id));
    return selectedOrders.filter((o) => !claimedIdSet.has(o.id));
  }, [selectedOrders, alreadyClaimedByOther]);

  const planned = useMemo(
    () =>
      buildPlannedCourierBlocks(
        effectiveSelectedOrders,
        allOrders,
        seqDate,
        setup,
        marketplace,
        serverSeqOverride || undefined
      ),
    [effectiveSelectedOrders, allOrders, seqDate, setup, marketplace, serverSeqOverride]
  );

  // Hitung item yang stok gudangnya kurang dari total kebutuhan di batch
  const shortageSummary = useMemo(() => {
    const reqBySku = new Map<string, { sku: string; nama: string; size: string; qtyReq: number }>();
    for (const block of planned.blocks) {
      for (const it of block.pickingItems) {
        const prev = reqBySku.get(it.sku);
        if (prev) prev.qtyReq += it.qty_req;
        else reqBySku.set(it.sku, { sku: it.sku, nama: it.nama_produk, size: it.size, qtyReq: it.qty_req });
      }
    }
    const list: Array<{
      sku: string;
      nama: string;
      size: string;
      qtyReq: number;
      whQty: number;
      storeStocks: Array<{ store: string; qty: number }>;
    }> = [];
    for (const item of reqBySku.values()) {
      const avail = stockMap.get(item.sku);
      const whQty = avail?.warehouseTotalQty ?? 0;
      if (whQty < item.qtyReq) {
        list.push({
          ...item,
          whQty,
          storeStocks: avail?.storeStocks || [],
        });
      }
    }
    return list;
  }, [planned.blocks, stockMap]);

  const handleCopyWa = (block: PlannedCourierBlock) => {
    const txt = generateOnlinePickingWaMessage(block, stockMap, undefined, marketplace);
    navigator.clipboard.writeText(txt);
    setCopiedBatch(block.batchNoSj);
    onShowToast(`Teks WA ${block.label} disalin`, 'info');
    setTimeout(() => setCopiedBatch(null), 2000);
  };

  const handleSubmit = async (bypassChecklistGuard = false) => {
    if (planned.blocks.length === 0) return;
    if (!checklistPrinted && !bypassChecklistGuard) {
      setShowChecklistWarning(true);
      return;
    }
    setShowChecklistWarning(false);
    setSubmitting(true);
    try {
      // Tugas Picking selalu dibuat di App untuk semua channel agar QR #OUT & status Picked selalu aktif
      const sendToApp = true;
      const sendWaFonnte = channel === 'wa' || (channel === 'app' && alsoSendWa);
      const res = await commitOnlineBatchPicking({
        blocks: planned.blocks,
        stockMap,
        allOrders,
        actor,
        sendToApp,
        sendWaFonnte,
        waGroupTarget: fonnteCfg.groupTarget,
        marketplace,
        setup,
        seqDate,
      });

      if (res.skippedOrders.length > 0) {
        onShowToast(
          `${res.skippedOrders.length} pesanan dilewati otomatis karena sudah diproses admin lain. ${res.actualPlannedOrders.length} pesanan sisanya diproses aman.`,
          'warning'
        );
      } else if (res.seqAdjusted && res.actualBlocks.length > 0) {
        const firstNo = res.actualBlocks[0].seqStart;
        const lastNo = res.actualBlocks[res.actualBlocks.length - 1].seqEnd;
        onShowToast(
          `Nomor urut otomatis diselaraskan ke #${firstNo}–#${lastNo} mengikuti batch terbaru dari admin lain.`,
          'info'
        );
      }

      if (channel === 'print') {
        const invMap = new Map<string, string>();
        for (const cb of res.createdBatches) {
          if (cb.invoicePicking) invMap.set(cb.batchNoSj, cb.invoicePicking);
        }
        onPrintPickingSj(res.actualBlocks, stockMap, invMap);
      }

      onCompleted({
        ...res,
        channel,
      });
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memproses batch picking', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92vh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Proses Batch, Ceklis & Kirim Tugas Picking
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {planned.plannedOrders.length} pesanan · Nomor urut{' '}
              <b className="font-mono text-slate-800 dark:text-slate-200">
                #{planned.seqStart} – #{planned.seqEnd}
              </b>{' '}
              ({planned.blocks.length} blok ekspedisi)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 text-xs">
          {/* Pilihan Tanggal Nomor Urut (Hari Ini vs Besok) */}
          <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2">
              <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  Tanggal Urutan Harian
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {dateDefaults.isAfterClosing
                    ? `Sudah lewat jam closing ${setup.closingHour} — disarankan masuk urutan besok (tetap bebas proses hari ini).`
                    : `Putaran nomor urut otomatis melanjutkan dari #${planned.seqStart} pada tanggal terpilih.`}
                </div>
              </div>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSeqDate(dateDefaults.todayStr)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  seqDate === dateDefaults.todayStr
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Hari Ini ({dateDefaults.todayStr.slice(5)})
              </button>
              <button
                type="button"
                onClick={() => setSeqDate(dateDefaults.tomorrowStr)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  seqDate === dateDefaults.tomorrowStr
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Besok ({dateDefaults.tomorrowStr.slice(5)})
              </button>
            </div>
          </div>

          {/* Peringatan Real-time jika ada pesanan yang ternyata sudah diproses admin lain */}
          {alreadyClaimedByOther.length > 0 && (
            <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 space-y-1.5">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>
                  {alreadyClaimedByOther.length} pesanan sudah diproses admin lain &amp; otomatis dikeluarkan dari batch ini
                </span>
              </div>
              <div className="text-[11px] leading-relaxed">
                {alreadyClaimedByOther
                  .slice(0, 8)
                  .map((o) => `${o.order_no}${o.daily_seq_no ? ` (#${o.daily_seq_no})` : ''}`)
                  .join(', ')}
                {alreadyClaimedByOther.length > 8 ? ` (+${alreadyClaimedByOther.length - 8} lainnya)` : ''}.
                {effectiveSelectedOrders.length > 0
                  ? ` Hanya ${effectiveSelectedOrders.length} pesanan baru yang akan diproses agar tidak terjadi picking ganda.`
                  : ' Tidak ada pesanan tersisa untuk diproses.'}
              </div>
            </div>
          )}

          {/* Info Stok Kurang di Gudang + Stok Store Maks 3 */}
          {!loadingStock && shortageSummary.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 space-y-1.5">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{shortageSummary.length} SKU stok rak gudang kurang dari kebutuhan batch</span>
              </div>
              <div className="space-y-1 text-[11px] max-h-28 overflow-y-auto">
                {shortageSummary.map((s) => (
                  <div key={s.sku} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <b className="font-mono">{s.sku}</b> — {s.nama} ({s.size}): butuh <b>{s.qtyReq}</b>, rak gudang{' '}
                      <b>{s.whQty}</b>
                    </span>
                    <span className="font-semibold text-amber-800 dark:text-amber-300">
                      {s.storeStocks.length > 0
                        ? `Stok Store: ${s.storeStocks.map((st) => `${st.store} [${st.qty}]`).join(' · ')}`
                        : 'Stok store prioritas kosong'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tahap 1: Lembar Ceklis Admin */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>1. Lembar Ceklis Admin (Urut Nomor Pesanan)</span>
                {checklistPrinted && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700">
                    <CheckCircle2 className="w-3 h-3" /> Sudah dicetak
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Berisi No. Urut #{planned.seqStart}–#{planned.seqEnd}, No. Pesanan, semua barang, hadiah, & kemasan untuk diceklis admin.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onPrintLabelA6 && (
                <button
                  type="button"
                  onClick={() => onPrintLabelA6(planned.plannedOrders)}
                  className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0"
                >
                  <Tag className="w-3.5 h-3.5" />
                  Label A6
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setChecklistPrinted(true);
                  setShowChecklistWarning(false);
                  onPrintChecklist(planned.plannedOrders, seqDate);
                }}
                className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Lembar Ceklis A4
              </button>
            </div>
          </div>

          {/* Tahap 2: Pilih Metode Kirim Tugas Picking */}
          <div className="space-y-2">
            <div className="font-bold text-slate-900 dark:text-white">
              2. Kirim Tugas Picking (1 Blok Ekspedisi = 1 Tugas Picking per Lokasi Rak)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setChannel('app')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  channel === 'app'
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  App Tugas Picking
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Terkoneksi live badge <b>Picked</b> & ringkasan item kurang di Sedang Diproses.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setChannel('wa')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  channel === 'wa'
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Grup WA + App Tugas Picking
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Otomatis buat Tugas Picking di App & kirim daftar picking per ekspedisi ke grup WA.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setChannel('print')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  channel === 'print'
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Printer className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  Print SJ + App Tugas Picking
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Otomatis kirim Tugas Picking ke App & cetak SJ Picking A4 ber-QR Code <b>#OUT</b>.
                </div>
              </button>
            </div>

            {channel === 'app' && (
              <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoSendWa}
                  onChange={(e) => setAlsoSendWa(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Sekaligus kirim pengumuman tugas ke Grup WA ({fonnteCfg.groupTarget || 'belum diatur'})
                </span>
              </label>
            )}
          </div>

          {/* Daftar Blok Ekspedisi yang Akan Dibuat */}
          <div className="space-y-2">
            <div className="font-bold text-slate-900 dark:text-white">
              Rincian Blok Picking ({planned.blocks.length} Batch)
            </div>
            <div className="space-y-2">
              {planned.blocks.map((block) => {
                const isExp = expandedBlock === block.batchNoSj;
                const sortedPickItems = sortPickingItemsByLocationPriority(
                  block.pickingItems,
                  (it) => stockMap.get(it.sku)?.primaryLokasi || '-'
                );

                return (
                  <div
                    key={block.batchNoSj}
                    className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden ${BLOCK_ACCENT[block.courierGroup]}`}
                  >
                    <div
                      onClick={() => setExpandedBlock(isExp ? null : block.batchNoSj)}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{block.label}</span>
                          <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                            No #{block.seqStart} – #{block.seqEnd}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">{block.batchNoSj}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {block.totalOrders} pesanan · {block.pickingItems.length} SKU ({block.totalPickQty} pcs diambil dari rak)
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyWa(block);
                          }}
                          className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold flex items-center gap-1"
                        >
                          {copiedBatch === block.batchNoSj ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Salin WA
                        </button>
                        {isExp ? (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {isExp && (
                      <div className="border-t border-slate-100 dark:border-slate-800 px-3.5 py-2 bg-slate-50/60 dark:bg-slate-800/30 divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                        {sortedPickItems.map((it) => {
                          const avail = stockMap.get(it.sku);
                          return (
                            <div key={it.sku} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-mono font-bold text-[10px]">
                                    <MapPin className="w-2.5 h-2.5" />
                                    {avail?.primaryLokasi || '-'}
                                  </span>
                                  <span className="font-mono font-bold text-slate-900 dark:text-white">{it.sku}</span>
                                  <span className="text-slate-600 dark:text-slate-300 truncate">{it.nama_produk}</span>
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  Untuk pesanan: {it.orderSeqNos.map((n) => `#${n}`).join(', ')}
                                  {avail ? ` · Stok rak: ${avail.warehouseTotalQty} pcs` : ''}
                                </div>
                              </div>
                              <span className="font-extrabold text-slate-900 dark:text-white tabular-nums shrink-0">
                                ×{it.qty_req}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Peringatan Pengaman Jika Lembar Ceklis Belum Dicetak */}
        {showChecklistWarning && (
          <div className="mx-4 sm:mx-6 mb-3 p-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Lembar Ceklis Admin belum dicetak.</div>
                <div className="text-[11px] opacity-90">
                  Sebaiknya cetak Lembar Ceklis lebih dulu sebelum memindah batch ke Sedang Diproses.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setChecklistPrinted(true);
                  setShowChecklistWarning(false);
                  onPrintChecklist(planned.plannedOrders, seqDate);
                }}
                className="py-1.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Ceklis A4
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                disabled={submitting}
                className="py-1.5 px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 font-semibold text-amber-900 dark:text-amber-200"
              >
                Tetap Proses Tanpa Cetak
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Setelah dikirim, pesanan masuk <b>Sedang Diproses</b> (khusus <b>Instan / Same Day</b> yang sudah punya resi langsung ke <b>Menunggu Pickup/Drop</b>).
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="py-2 px-3.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={submitting || syncingServerPreview || planned.blocks.length === 0}
              className="py-2 px-4 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs flex items-center gap-1.5 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Memproses...
                </>
              ) : syncingServerPreview ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Sinkron Server...
                </>
              ) : (
                <>
                  {channel === 'app'
                    ? 'Kirim ke Tugas Picking'
                    : channel === 'wa'
                      ? 'Kirim WA + Tugas Picking'
                      : 'Cetak SJ + Tugas Picking'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
