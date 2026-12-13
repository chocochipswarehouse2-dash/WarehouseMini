import React, { useState, useMemo, useEffect } from 'react';
import { lookupProductBySku } from '../../../utils/productLookup';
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
  RefreshCw,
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
  resolveOnlineWaGroupTarget,
  resolveBlokFWaGroupTarget,
  computeDisplayStoreStocksForSku,
} from '../../../services/onlineFulfilmentService';
import { getBlokFSjCode } from '../../../services/pickingZoneAndAuditService';
import { getFonnteConfig } from '../../../services/whatsapp';
import {
  fetchActivePickingReservationsForSkus,
  allocateBlocksByZoneWithReservations,
  ActiveSkuReservation,
  isKosongOrEmptyLocation,
  deltaSyncLiveStockForSkus,
  getChannelStockSyncTimestamp,
  StockDeltaChange,
} from '../../../services/pickingZoneAndAuditService';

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
  onStockMapUpdated?: (nextStockMap: Map<string, SkuAvailabilityInfo>) => void;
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
  onStockMapUpdated,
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
  const [activeReservations, setActiveReservations] = useState<Map<string, ActiveSkuReservation>>(new Map());
  const channelSyncKey = `online:${marketplace}`;
  const [liveStockMap, setLiveStockMap] = useState<Map<string, SkuAvailabilityInfo>>(() => new Map(stockMap));
  const [lastStockSyncIso, setLastStockSyncIso] = useState<string | null>(
    () => getChannelStockSyncTimestamp(channelSyncKey)
  );
  const [deltaSyncing, setDeltaSyncing] = useState<boolean>(false);
  const [deltaChanges, setDeltaChanges] = useState<StockDeltaChange[]>([]);

  useEffect(() => {
    setLiveStockMap((prev) => {
      if (stockMap.size === 0) return prev;
      const merged = new Map(prev);
      stockMap.forEach((val, key) => {
        if (!merged.has(key)) merged.set(key, val);
      });
      return merged;
    });
  }, [stockMap]);

  const fonnteCfg = useMemo(() => getFonnteConfig(), []);
  const effectiveOnlineWaGroup = useMemo(() => resolveOnlineWaGroupTarget(setup), [setup]);
  const effectiveBlokFWaGroup = useMemo(() => resolveBlokFWaGroupTarget(setup), [setup]);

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

  // Ambil reservasi stok dari antrean picking_list aktif lintas channel (on-demand hanya untuk SKU batch ini)
  const batchSkuSignature = useMemo(() => {
    const skus = new Set<string>();
    for (const b of planned.blocks) {
      for (const it of b.pickingItems) {
        if (it.sku) skus.add(String(it.sku).trim().toUpperCase());
      }
    }
    return Array.from(skus).sort().join(',');
  }, [planned.blocks]);

  useEffect(() => {
    if (!batchSkuSignature) {
      setActiveReservations(new Map());
      return;
    }
    let cancelled = false;
    fetchActivePickingReservationsForSkus(batchSkuSignature.split(','))
      .then((resMap) => {
        if (!cancelled) setActiveReservations(resMap);
      })
      .catch(() => {
        if (!cancelled) setActiveReservations(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [batchSkuSignature]);

  // Alokasi 2-Zona (Warehouse vs Blok F) memperhitungkan antrean picking aktif lintas channel
  const zoneAllocations = useMemo(
    () =>
      allocateBlocksByZoneWithReservations(
        planned.blocks.map((b) => ({
          batchNoSj: b.batchNoSj,
          pickingItems: b.pickingItems.map((it) => ({
            sku: it.sku,
            nama_produk: it.nama_produk,
            size: it.size,
            qty_req: it.qty_req,
            orderSeqNos: it.orderSeqNos,
          })),
        })),
        liveStockMap,
        activeReservations
      ),
    [planned.blocks, liveStockMap, activeReservations]
  );

  // Hitung item yang stok bebasnya kurang dari kebutuhan (memperhitungkan reservasi antrean picking aktif)
  const shortageSummary = useMemo(() => {
    const list: Array<{
      sku: string;
      nama: string;
      size: string;
      qtyReq: number;
      whQty: number;
      reservedQty: number;
      kosongQty: number;
      reason: 'STOK_FISIK_KURANG' | 'TERPAKAI_BATCH_LAIN';
      holdingBatches: Array<{ no_sj: string; qty: number }>;
      storeStocks: Array<{ store: string; qty: number }>;
    }> = [];
    const seen = new Map<string, number>();

    for (const alloc of zoneAllocations.values()) {
      for (const it of alloc.warehouseItems) {
        if (!it.isKosong) continue;
        const avail = liveStockMap.get(it.sku);
        const resv = activeReservations.get(it.sku);
        const existingIdx = seen.get(it.sku);
        if (existingIdx !== undefined) {
          list[existingIdx].kosongQty += it.qty_req;
          list[existingIdx].qtyReq += it.qty_req;
        } else {
          seen.set(it.sku, list.length);
          list.push({
            sku: it.sku,
            nama: it.nama_produk,
            size: it.size,
            qtyReq: it.qty_req,
            whQty: avail?.warehouseTotalQty ?? 0,
            reservedQty: resv?.totalReserved ?? 0,
            kosongQty: it.qty_req,
            reason: it.kosongReason === 'TERPAKAI_BATCH_LAIN' ? 'TERPAKAI_BATCH_LAIN' : 'STOK_FISIK_KURANG',
            holdingBatches: (resv?.holdingBatches || []).map((h) => ({ no_sj: h.no_sj, qty: h.qty })),
            storeStocks: avail?.storeStocks || [],
          });
        }
      }
    }
    return list;
  }, [zoneAllocations, liveStockMap, activeReservations]);

  const totalBlokFBlocksCount = useMemo(() => {
    let cnt = 0;
    for (const alloc of zoneAllocations.values()) {
      if (alloc.hasBlokF) cnt += 1;
    }
    return cnt;
  }, [zoneAllocations]);

  const formatSyncTime = (iso?: string | null) => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return '-';
    }
  };

  // Pass 2: Delta Update Lokasi super-hemat egress (cek mutasi log_produk + stok_real_fisik sejak sync awal)
  const runDeltaLocationSync = async (silentIfNoChange = false) => {
    const skus = batchSkuSignature ? batchSkuSignature.split(',').filter(Boolean) : [];
    if (skus.length === 0) return { stockMap: liveStockMap, changes: [] as StockDeltaChange[] };
    setDeltaSyncing(true);
    try {
      const res = await deltaSyncLiveStockForSkus<SkuAvailabilityInfo>({
        skus,
        currentStockMap: liveStockMap,
        sinceIso: lastStockSyncIso,
        channelKey: channelSyncKey,
        alsoRefreshReservations: true,
        buildFallbackEntry: (sku) => ({
          sku,
          warehouseTotalQty: 0,
          primaryLokasi: '-',
          locations: [],
          storeStocks: computeDisplayStoreStocksForSku(sku, setup),
        }),
      });
      setLiveStockMap(res.stockMap);
      setLastStockSyncIso(res.checkedAtIso);
      if (res.activeReservations) {
        setActiveReservations(res.activeReservations);
      }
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
          onShowToast('Delta Update: seluruh lokasi & stok SKU batch ini masih sama (terkini).', 'success');
        }
      }
      return { stockMap: res.stockMap, changes: res.changes };
    } catch {
      return { stockMap: liveStockMap, changes: [] as StockDeltaChange[] };
    } finally {
      setDeltaSyncing(false);
    }
  };

  const handleCopyWa = (block: PlannedCourierBlock, zone: 'WAREHOUSE' | 'BLOK_F' = 'WAREHOUSE') => {
    const alloc = zoneAllocations.get(block.batchNoSj);
    let targetBlock: PlannedCourierBlock = block;
    if (zone === 'BLOK_F' && alloc && alloc.blokFItems.length > 0) {
      targetBlock = {
        ...block,
        batchNoSj: getBlokFSjCode(block.batchNoSj),
        parentBatchNoSj: block.batchNoSj,
        zone: 'BLOK_F',
        label: `${block.label} · BLOK F`,
        allocatedItems: alloc.blokFItems,
        totalPickQty: alloc.blokFItems.reduce((s, it) => s + it.qty_req, 0),
      };
    } else if (alloc) {
      targetBlock = { ...block, zone: 'WAREHOUSE', allocatedItems: alloc.warehouseItems };
    }
    const txt = generateOnlinePickingWaMessage(targetBlock, liveStockMap, undefined, marketplace);
    navigator.clipboard.writeText(txt);
    setCopiedBatch(`${block.batchNoSj}:${zone}`);
    onShowToast(`Teks WA ${targetBlock.label} disalin`, 'info');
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
      // PASS 2 OTOMATIS (tepat di detik klik Kirim / Cetak):
      // Cek delta mutasi sejak import / buka modal agar lokasi rak pada SJ/WA/App 100% terkini.
      const deltaRes = await runDeltaLocationSync(true);
      const freshStockMap = deltaRes.stockMap;
      if (deltaRes.changes.length > 0) {
        const movedPreview = deltaRes.changes
          .slice(0, 2)
          .map((c) => `${c.sku}: ${c.prevPrimaryLokasi}→${c.nextPrimaryLokasi}`)
          .join(', ');
        onShowToast(
          `Delta Update otomatis: ${deltaRes.changes.length} SKU diperbarui lokasinya sebelum kirim (${movedPreview}${deltaRes.changes.length > 2 ? `, +${deltaRes.changes.length - 2}` : ''}).`,
          'info'
        );
      }

      // Tugas Picking selalu dibuat di App untuk semua channel agar QR #OUT & status Picked selalu aktif
      const sendToApp = true;
      const sendWaFonnte = channel === 'wa' || (channel === 'app' && alsoSendWa);
      const res = await commitOnlineBatchPicking({
        blocks: planned.blocks,
        stockMap: freshStockMap,
        allOrders,
        actor,
        sendToApp,
        sendWaFonnte,
        waGroupTarget: effectiveOnlineWaGroup,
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
        onPrintPickingSj(res.actualBlocks, freshStockMap, invMap);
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

          {/* Pass 2 Delta Update Bar (Hemat Egress — hanya cek mutasi sejak sync awal + otomatis saat Kirim/Cetak) */}
          <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <MapPin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>
                  Lokasi rak terakhir disinkronkan <b className="font-mono text-slate-900 dark:text-white">{formatSyncTime(lastStockSyncIso)}</b> ·{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    Delta Update otomatis berjalan tepat saat klik Kirim / Cetak.
                  </span>
                </span>
              </div>
              <button
                type="button"
                disabled={deltaSyncing || submitting || !batchSkuSignature}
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
                {deltaChanges.length > 6 && (
                  <span className="text-slate-500">+{deltaChanges.length - 6} lainnya</span>
                )}
              </div>
            )}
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

          {/* Info Stok Kurang / Terpakai Antrean Picking Aktif + Stok Store (WAJIB MERAH BOLD) */}
          {!loadingStock && shortageSummary.length > 0 && (
            <div className="p-3 rounded-xl border border-rose-300 bg-rose-50/80 dark:border-rose-800 dark:bg-rose-950/40 text-slate-800 dark:text-slate-100 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-rose-700 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>
                  {shortageSummary.length} SKU stok bebas kurang — tetap masuk lembar picking Warehouse dengan tanda Kosong
                </span>
              </div>
              <div className="space-y-1.5 text-[11px] max-h-36 overflow-y-auto">
                {shortageSummary.map((s) => (
                  <div
                    key={s.sku}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 bg-white/80 dark:bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-rose-200/70 dark:border-rose-900/60"
                  >
                    <div>
                      <b className="font-mono">{s.sku}</b> — {s.nama} ({s.size}):{' '}
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        Kosong ×{s.kosongQty}
                      </span>{' '}
                      (Stok fisik rak: <b>{s.whQty}</b>
                      {s.reservedQty > 0 ? `, terpakai antrean picking: ${s.reservedQty}` : ''})
                      {s.reason === 'TERPAKAI_BATCH_LAIN' && s.holdingBatches.length > 0 && (
                        <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold mt-0.5">
                          Dipakai batch aktif: {s.holdingBatches.slice(0, 3).map((h) => `${h.no_sj} (${h.qty})`).join(', ')}
                        </div>
                      )}
                    </div>
                    <span className="font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      {s.storeStocks.length > 0
                        ? `Store: ${s.storeStocks.map((st) => `${st.store} [${st.qty}]`).join(' · ')}`
                        : 'Kosong (Store juga kosong)'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Info Pemisahan 2 Zona Warehouse vs Blok F */}
          {!loadingStock && totalBlokFBlocksCount > 0 && (
            <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 text-[11px] flex items-start gap-2">
              <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  Pemisahan 2 Zona Aktif ({totalBlokFBlocksCount} blok memiliki stok di area Blok F)
                </div>
                <div className="mt-0.5 leading-relaxed">
                  Tugas picking otomatis dipisah menjadi <b>Warehouse</b> (<span className="font-mono">batch_id</span>) dan{' '}
                  <b>Blok F</b> (<span className="font-mono">batch_id-BF</span>) dengan QR <span className="font-mono">#OUT</span> dan kertas SJ berbeda.
                  Pesan WA Blok F otomatis dikirim ke <span className="font-mono font-semibold">{effectiveBlokFWaGroup}</span>.
                </div>
              </div>
            </div>
          )}

          {/* Tahap 1: Lembar Ceklis Admin */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2.5 min-w-0">
            <div className="min-w-[220px] flex-1">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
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
            <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                  Sekaligus kirim daftar picking ke Grup WA Online ({effectiveOnlineWaGroup})
                </span>
              </label>
            )}

            {(channel === 'wa' || (channel === 'app' && alsoSendWa)) && (
              <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-[11px] space-y-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-emerald-900 dark:text-emerald-200">
                  <span>
                    Target Grup Online: <b className="font-mono">{effectiveOnlineWaGroup}</b>
                  </span>
                  {totalBlokFBlocksCount > 0 && (
                    <span>
                      · Grup Blok F (-BF): <b className="font-mono">{effectiveBlokFWaGroup}</b>
                    </span>
                  )}
                </div>
                {!fonnteCfg.token && (
                  <div className="text-rose-600 dark:text-rose-400 font-bold">
                    ⚠️ Token Fonnte belum terisi. Atur Token Fonnte di Pengaturan &gt; Integrasi WhatsApp agar pesan WA terkirim.
                  </div>
                )}
              </div>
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
                const alloc = zoneAllocations.get(block.batchNoSj);
                const whQtyTotal = alloc ? alloc.warehouseItems.reduce((s, x) => s + x.qty_req, 0) : block.totalPickQty;
                const bfQtyTotal = alloc ? alloc.blokFItems.reduce((s, x) => s + x.qty_req, 0) : 0;
                const kosongQtyTotal = alloc
                  ? alloc.warehouseItems.filter((x) => x.isKosong).reduce((s, x) => s + x.qty_req, 0)
                  : 0;
                const sortedWhItems = alloc
                  ? sortPickingItemsByLocationPriority(alloc.warehouseItems, (it) => it.lokasi || '-')
                  : [];
                const sortedBfItems = alloc
                  ? sortPickingItemsByLocationPriority(alloc.blokFItems, (it) => it.lokasi || 'TIKTOK')
                  : [];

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
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          <span>{block.totalOrders} pesanan · Warehouse: <b>{whQtyTotal} pcs</b></span>
                          {bfQtyTotal > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 font-bold text-[10px]">
                              + Blok F (-BF): {bfQtyTotal} pcs
                            </span>
                          )}
                          {kosongQtyTotal > 0 && (
                            <span className="font-bold text-rose-600 dark:text-rose-400 text-[10px]">
                              · Kosong: {kosongQtyTotal} pcs
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyWa(block, 'WAREHOUSE');
                          }}
                          className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold flex items-center gap-1"
                        >
                          {copiedBatch === `${block.batchNoSj}:WAREHOUSE` ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Salin WA
                        </button>
                        {bfQtyTotal > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyWa(block, 'BLOK_F');
                            }}
                            className="py-1 px-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold flex items-center gap-1"
                          >
                            {copiedBatch === `${block.batchNoSj}:BLOK_F` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            Salin Blok F
                          </button>
                        )}
                        {isExp ? (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {isExp && (
                      <div className="border-t border-slate-100 dark:border-slate-800 px-3.5 py-2 bg-slate-50/60 dark:bg-slate-800/30 space-y-2 max-h-56 overflow-y-auto">
                        {sortedWhItems.length > 0 && (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 pb-1">
                              Zona Warehouse ({block.batchNoSj})
                            </div>
                            {sortedWhItems.map((it, idx) => {
                              const avail = liveStockMap.get(it.sku);
                              const isEmpty = it.isKosong || isKosongOrEmptyLocation(it.lokasi);
                              const master = lookupProductBySku(it.sku, undefined, it.nama_produk, it.size);
                              const dispName = master.nama_produk || it.nama_produk;
                              const dispSize = master.size && master.size !== '-' ? master.size : it.size && it.size !== '-' ? it.size : '';
                              return (
                                <div key={`${it.sku}-wh-${idx}`} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {isEmpty ? (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 font-mono font-bold text-rose-600 dark:text-rose-400 text-[10px]">
                                          {it.kosongReason === 'TERPAKAI_BATCH_LAIN' ? 'KOSONG (TERPAKAI BATCH)' : 'KOSONG'}
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-mono font-bold text-[10px]">
                                          <MapPin className="w-2.5 h-2.5" />
                                          {it.lokasi}
                                        </span>
                                      )}
                                      <span className="font-mono font-bold text-slate-900 dark:text-white">{it.sku}</span>
                                      {dispSize && (
                                        <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                                          Size {dispSize}
                                        </span>
                                      )}
                                      <span className="text-slate-600 dark:text-slate-300 truncate">{dispName}</span>
                                    </div>
                                    <div className="text-[10px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                                      <span>Pesanan: {it.orderSeqNos.map((n) => `#${n}`).join(', ')}</span>
                                      {!isEmpty && it.locationDetail && <span>· Rak: {it.locationDetail}</span>}
                                      {isEmpty && avail && avail.storeStocks.length > 0 && (
                                        <span className="font-bold text-rose-600 dark:text-rose-400">
                                          · Store: {avail.storeStocks.map((st) => `${st.store} [${st.qty}]`).join(', ')}
                                        </span>
                                      )}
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

                        {sortedBfItems.length > 0 && (
                          <div className="divide-y divide-indigo-100 dark:divide-indigo-900/50 pt-1.5 border-t border-indigo-200 dark:border-indigo-900/60">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 pb-1">
                              Zona Blok F ({alloc?.blokFBatchNoSj}) — Tugas &amp; QR Terpisah
                            </div>
                            {sortedBfItems.map((it, idx) => {
                              const master = lookupProductBySku(it.sku, undefined, it.nama_produk, it.size);
                              const dispName = master.nama_produk || it.nama_produk;
                              const dispSize = master.size && master.size !== '-' ? master.size : it.size && it.size !== '-' ? it.size : '';
                              return (
                                <div key={`${it.sku}-bf-${idx}`} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600 text-white font-mono font-bold text-[10px]">
                                        <MapPin className="w-2.5 h-2.5" />
                                        {it.lokasi}
                                      </span>
                                      <span className="font-mono font-bold text-slate-900 dark:text-white">{it.sku}</span>
                                      {dispSize && (
                                        <span className="px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold text-indigo-700 dark:text-indigo-200">
                                          Size {dispSize}
                                        </span>
                                      )}
                                      <span className="text-slate-600 dark:text-slate-300 truncate">{dispName}</span>
                                    </div>
                                    <div className="text-[10px] text-slate-500 mt-0.5">
                                      Pesanan: {it.orderSeqNos.map((n) => `#${n}`).join(', ')}
                                      {it.locationDetail ? ` · Rak: ${it.locationDetail}` : ''}
                                    </div>
                                  </div>
                                  <span className="font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums shrink-0">
                                    ×{it.qty_req}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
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
            Setelah dikirim, semua pesanan masuk <b>Sedang Diproses</b>. Lanjutkan <b>Scan Packing CCTV</b> untuk pindah ke <b>Menunggu Pickup/Drop</b>.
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
