import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  X,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  Send,
  RotateCcw,
  PauseCircle,
  PackageX,
  Layers,
  MapPin,
  Clock,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { ProductItem } from '../../../types';
import { lookupProductBySku } from '../../../utils/productLookup';
import {
  OverPickAlertEntry,
  WrongSkuAlertEntry,
  SkuObstacleDiagnosis,
  ObstacleRootCause,
  diagnosePickingObstaclesForSkus,
  sendShortageToBlokFPickingSupabase,
  sendShortageToWarehousePickingSupabase,
  generatePickingObstaclesWaReport,
} from '../../../services/pickingZoneAndAuditService';

export interface NormalizedShortPickAlert {
  sku: string;
  nama_produk: string;
  size?: string;
  shortQty: number;
  batchNoSj: string;
  invoicePicking?: string;
  orderNo: string;
  orderSeqNo?: number;
  recipientName?: string;
  orderId?: string;
}

interface OnlinePickingObstaclesModalProps {
  marketplaceLabel: string;
  shortPickAlerts: NormalizedShortPickAlert[];
  overPickAlerts: OverPickAlertEntry[];
  wrongSkuAlerts: WrongSkuAlertEntry[];
  storePriority: string[];
  productCatalog: ProductItem[];
  blokFWaGroupTarget?: string;
  onClose: () => void;
  onMoveOrdersToPending?: (orderNos: string[], suggestedReason: string) => void;
  onAfterPickingAction?: () => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

type ObstacleTab = 'short' | 'over' | 'wrong';

interface GroupedShortSku {
  key: string;
  sku: string;
  nama_produk: string;
  size: string;
  batchNoSj: string;
  invoicePicking?: string;
  totalShortQty: number;
  affectedOrders: Array<{
    orderNo: string;
    orderSeqNo?: number;
    recipientName?: string;
    shortQty: number;
  }>;
}

const ROOT_CAUSE_BADGE: Record<ObstacleRootCause, string> = {
  SELISIH_PESANAN:
    'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  SELISIH_STOK:
    'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700',
  STOK_DI_BLOK_F:
    'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700',
  HANYA_DI_STORE:
    'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700',
  STOK_HABIS_TOTAL:
    'bg-rose-100 text-rose-800 border-rose-400 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-700',
};

export const OnlinePickingObstaclesModal: React.FC<OnlinePickingObstaclesModalProps> = ({
  marketplaceLabel,
  shortPickAlerts,
  overPickAlerts,
  wrongSkuAlerts,
  storePriority,
  productCatalog,
  blokFWaGroupTarget,
  onClose,
  onMoveOrdersToPending,
  onAfterPickingAction,
  onShowToast,
}) => {
  const defaultTab: ObstacleTab =
    shortPickAlerts.length > 0 ? 'short' : wrongSkuAlerts.length > 0 ? 'wrong' : 'over';
  const [activeTab, setActiveTab] = useState<ObstacleTab>(defaultTab);
  const [diagMap, setDiagMap] = useState<Map<string, SkuObstacleDiagnosis>>(new Map());
  const [loadingDiag, setLoadingDiag] = useState<boolean>(false);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);

  const groupedShort = useMemo<GroupedShortSku[]>(() => {
    const map = new Map<string, GroupedShortSku>();
    for (const al of shortPickAlerts) {
      const sku = String(al.sku || '').trim().toUpperCase();
      const batch = String(al.batchNoSj || '').trim().toUpperCase();
      if (!sku) continue;
      const master = lookupProductBySku(sku, productCatalog, al.nama_produk, al.size);
      const resolvedName = master.nama_produk || al.nama_produk || sku;
      const resolvedSize = master.size || al.size || '-';
      const key = `${batch}::${sku}`;
      const prev = map.get(key);
      if (prev) {
        prev.totalShortQty += Math.max(1, Number(al.shortQty) || 1);
        prev.affectedOrders.push({
          orderNo: al.orderNo,
          orderSeqNo: al.orderSeqNo,
          recipientName: al.recipientName,
          shortQty: Math.max(1, Number(al.shortQty) || 1),
        });
      } else {
        map.set(key, {
          key,
          sku,
          nama_produk: resolvedName,
          size: resolvedSize,
          batchNoSj: batch,
          invoicePicking: al.invoicePicking,
          totalShortQty: Math.max(1, Number(al.shortQty) || 1),
          affectedOrders: [
            {
              orderNo: al.orderNo,
              orderSeqNo: al.orderSeqNo,
              recipientName: al.recipientName,
              shortQty: Math.max(1, Number(al.shortQty) || 1),
            },
          ],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalShortQty - a.totalShortQty);
  }, [shortPickAlerts, productCatalog]);

  const runCrosscheck = useCallback(async () => {
    if (groupedShort.length === 0) {
      setDiagMap(new Map());
      return;
    }
    setLoadingDiag(true);
    try {
      const shortBySku = new Map<string, number>();
      const excludeBatches = new Set<string>();
      for (const g of groupedShort) {
        shortBySku.set(g.sku, (shortBySku.get(g.sku) || 0) + g.totalShortQty);
        if (g.batchNoSj) excludeBatches.add(g.batchNoSj);
      }
      const res = await diagnosePickingObstaclesForSkus(
        shortBySku,
        storePriority,
        productCatalog,
        Array.from(excludeBatches)
      );
      setDiagMap(res);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal melakukan kroscek stok cadangan', 'error');
    } finally {
      setLoadingDiag(false);
    }
  }, [groupedShort, storePriority, productCatalog, onShowToast]);

  useEffect(() => {
    runCrosscheck();
  }, [runCrosscheck]);

  const handleSendToBlokF = async (group: GroupedShortSku, diag: SkuObstacleDiagnosis) => {
    const actionKey = `bf::${group.key}`;
    setBusyActionKey(actionKey);
    try {
      const topLoc = diag.blokFLocs[0]?.lokasi || 'BLOK F';
      const sendQty = Math.min(group.totalShortQty, Math.max(1, diag.freeBlokFQty));
      const res = await sendShortageToBlokFPickingSupabase({
        parentBatchId: group.batchNoSj,
        marketplaceLabel,
        items: [
          {
            sku: group.sku,
            nama_produk: group.nama_produk,
            size: group.size,
            qty_req: sendQty,
            lokasi: topLoc,
          },
        ],
        blokFWaGroupTarget,
      });
      onShowToast(
        `Tugas picking Blok F (${res.blokFSj}${res.invoicePicking ? ` · ${res.invoicePicking}` : ''}) berhasil dikirim${
          res.waSent ? ' + WA Blok F terkirim' : ''
        }.`,
        'success'
      );
      onAfterPickingAction?.();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim tugas ke Blok F', 'error');
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleReopenWarehouse = async (group: GroupedShortSku) => {
    const actionKey = `wh::${group.key}`;
    setBusyActionKey(actionKey);
    try {
      const res = await sendShortageToWarehousePickingSupabase(group.batchNoSj);
      if (!res.success) {
        onShowToast(res.error || 'Tidak ada sisa yang perlu dibuka ulang di Warehouse.', 'warning');
      } else {
        onShowToast(`Sisa tugas picking Warehouse (${group.batchNoSj}) berhasil dibuka kembali.`, 'success');
        onAfterPickingAction?.();
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal membuka ulang tugas Warehouse', 'error');
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleCopyWaReport = () => {
    const text = generatePickingObstaclesWaReport({
      marketplaceLabel,
      shortItems: groupedShort.map((g) => ({
        sku: g.sku,
        nama_produk: g.nama_produk,
        size: g.size,
        shortQty: g.totalShortQty,
        batchNoSj: g.batchNoSj,
        orderNos: g.affectedOrders.map((o) => (o.orderSeqNo ? `#${o.orderSeqNo} ${o.orderNo}` : o.orderNo)),
        diagnosis: diagMap.get(g.sku),
      })),
      overPickAlerts,
      wrongSkuAlerts,
    });
    navigator.clipboard.writeText(text);
    setCopiedReport(true);
    onShowToast('Laporan kendala picking berhasil disalin untuk WhatsApp', 'info');
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const totalAlerts = groupedShort.length + overPickAlerts.length + wrongSkuAlerts.length;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92vh]">
        {/* Mobile drag handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                Hambatan Picking &amp; Kroscek Stok — {marketplaceLabel}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Analisa langsung selisih hasil scan <span className="font-mono font-semibold">#OUT</span> terhadap daftar picking &amp; ketersediaan stok cadangan lintas lokasi.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={runCrosscheck}
              disabled={loadingDiag}
              className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDiag ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Kroscek Ulang</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Bar (horizontal swipe on mobile) */}
        <div className="flex items-center gap-1.5 px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('short')}
            className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'short'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <PackageX className="w-3.5 h-3.5" />
            Kurang / Gagal Picking ({groupedShort.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('over')}
            className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'over'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Lebih Ambil ({overPickAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('wrong')}
            className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'wrong'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Salah Ambil SKU ({wrongSkuAlerts.length})
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          {/* TAB 1: SHORT PICK */}
          {activeTab === 'short' && (
            <>
              {groupedShort.length === 0 ? (
                <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada produk kurang / gagal picking saat ini.
                </div>
              ) : (
                groupedShort.map((g) => {
                  const diag = diagMap.get(g.sku);
                  const orderNos = Array.from(new Set(g.affectedOrders.map((o) => o.orderNo)));
                  const suggestedReason = diag
                    ? `Gagal picking ${g.sku} (-${g.totalShortQty} pcs) — ${diag.rootCauseLabel}${
                        diag.storeStocks.length > 0
                          ? ` · Store: ${diag.storeStocks.slice(0, 3).map((s) => `${s.store} [${s.qty}]`).join(', ')}`
                          : ''
                      }`
                    : `Gagal picking ${g.sku} (-${g.totalShortQty} pcs)`;

                  return (
                    <div
                      key={g.key}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3.5 space-y-3"
                    >
                      {/* Top row: SKU, qty short, diagnosis pill */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                              {g.sku}
                            </span>
                            {g.size && g.size !== '-' && (
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 text-[11px]">
                                Size {g.size}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 font-bold text-rose-600 dark:text-rose-400 text-[11px]">
                              Kurang {g.totalShortQty} pcs
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              Batch: {g.batchNoSj}
                              {g.invoicePicking ? ` · ${g.invoicePicking}` : ''}
                            </span>
                          </div>
                          <div className="text-slate-700 dark:text-slate-300 font-medium mt-0.5">
                            {g.nama_produk}
                            {g.size && g.size !== '-' ? ` · Size ${g.size}` : ''}
                          </div>
                        </div>

                        {loadingDiag && !diag ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 shrink-0">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Menganalisa stok...
                          </span>
                        ) : diag ? (
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 ${
                              ROOT_CAUSE_BADGE[diag.rootCause]
                            }`}
                          >
                            {diag.rootCauseLabel}
                          </span>
                        ) : null}
                      </div>

                      {/* Affected Orders */}
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-3 py-2">
                        <span className="font-bold text-slate-800 dark:text-slate-100">Pesanan Terdampak: </span>
                        {g.affectedOrders.map((o, idx) => (
                          <span key={`${o.orderNo}-${idx}`} className="inline-block mr-2">
                            {o.orderSeqNo ? <b className="font-mono text-indigo-600 dark:text-indigo-400">#{o.orderSeqNo}</b> : null}{' '}
                            <span className="font-mono font-semibold">{o.orderNo}</span>
                            {o.recipientName ? ` (${o.recipientName})` : ''} ×{o.shortQty}
                            {idx < g.affectedOrders.length - 1 ? ',' : ''}
                          </span>
                        ))}
                      </div>

                      {/* Stock Crosscheck Breakdown */}
                      {diag && (
                        <div className="space-y-2">
                          <div className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                            {diag.rootCauseHint}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                            {/* Warehouse + Kolian */}
                            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                                <MapPin className="w-3 h-3" /> Warehouse &amp; Kolian
                              </div>
                              <div className="mt-1">
                                {diag.warehouseLocs.length + diag.kolianLocs.length > 0 ? (
                                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                                    {[...diag.warehouseLocs, ...diag.kolianLocs]
                                      .map((l) => `${l.lokasi} (${l.qty})`)
                                      .join(', ')}
                                  </span>
                                ) : (
                                  <span className="font-bold text-rose-600 dark:text-rose-400">Kosong (0 pcs)</span>
                                )}
                              </div>
                            </div>

                            {/* Blok F */}
                            <div className="p-2.5 rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-indigo-50/40 dark:bg-indigo-950/30">
                              <div className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                                Zona Blok F
                              </div>
                              <div className="mt-1">
                                {diag.blokFLocs.length > 0 ? (
                                  <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                    {diag.blokFLocs.map((l) => `${l.lokasi} (${l.qty})`).join(', ')}
                                  </span>
                                ) : (
                                  <span className="font-bold text-rose-600 dark:text-rose-400">Kosong (0 pcs)</span>
                                )}
                              </div>
                            </div>

                            {/* Store Stocks — MANDATORY BOLD RED */}
                            <div className="p-2.5 rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20">
                              <div className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">
                                Stok Store (Master)
                              </div>
                              <div className="mt-1 font-bold text-rose-600 dark:text-rose-400">
                                {diag.storeStocks.length > 0
                                  ? diag.storeStocks
                                      .slice(0, 5)
                                      .map((s) => `${s.store} [${s.qty}]`)
                                      .join(' · ')
                                  : 'Kosong (Semua Store 0)'}
                              </div>
                            </div>

                            {/* Antrean Batch Lain & Info Perbaikan */}
                            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Antrean &amp; Info Lain
                              </div>
                              <div className="mt-1 space-y-0.5">
                                {diag.holdingBatches.length > 0 ? (
                                  <div className="text-amber-700 dark:text-amber-300 font-semibold">
                                    Ditahan {diag.holdingBatches.length} batch ({diag.activeReservedQty} pcs):{' '}
                                    <span className="font-mono">
                                      {diag.holdingBatches
                                        .slice(0, 2)
                                        .map((b) => `${b.no_sj}(${b.qty})`)
                                        .join(', ')}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="text-slate-500">Tidak ada antrean batch lain</div>
                                )}
                                {diag.perbaikanLocs.length > 0 && (
                                  <div className="text-slate-500 text-[10px]">
                                    Perbaikan/Sortir: {diag.perbaikanLocs.map((l) => `${l.lokasi}(${l.qty})`).join(', ')}
                                  </div>
                                )}
                                {diag.recentOutToday.length > 0 && (
                                  <div className="text-slate-500 text-[10px]">
                                    #OUT 24 jam terakhir: {diag.recentOutToday.reduce((s, r) => s + r.qty, 0)} pcs ({diag.recentOutToday[0].operator} @ {diag.recentOutToday[0].lokasi})
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 1-Click Follow-Up Actions */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {diag.freeBlokFQty > 0 && (
                              <button
                                type="button"
                                disabled={busyActionKey === `bf::${g.key}`}
                                onClick={() => handleSendToBlokF(g, diag)}
                                className="py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                              >
                                {busyActionKey === `bf::${g.key}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Send className="w-3.5 h-3.5" />
                                )}
                                Kirim Sisa ke Picking Blok F
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busyActionKey === `wh::${g.key}`}
                              onClick={() => handleReopenWarehouse(g)}
                              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {busyActionKey === `wh::${g.key}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                              Lanjutkan Sisa Picking Warehouse
                            </button>

                            {onMoveOrdersToPending && orderNos.length > 0 && (
                              <button
                                type="button"
                                onClick={() => onMoveOrdersToPending(orderNos, suggestedReason)}
                                className="py-2 px-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/40 hover:bg-rose-100/70 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                                Pindahkan ke Pending ({orderNos.length})
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {/* TAB 2: OVER PICK */}
          {activeTab === 'over' && (
            <>
              {overPickAlerts.length === 0 ? (
                <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada temuan lebih ambil (Over-Pick) pada batch aktif.
                </div>
              ) : (
                overPickAlerts.map((ov, idx) => {
                  const ovMaster = lookupProductBySku(ov.sku, productCatalog, ov.nama_produk);
                  const ovName = ovMaster.nama_produk || ov.nama_produk || ov.sku;
                  const ovSize = ovMaster.size && ovMaster.size !== '-' ? ovMaster.size : '';
                  return (
                    <div
                      key={`${ov.invoicePicking}-${ov.sku}-${idx}`}
                      className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                            {ov.sku}
                          </span>
                          {ovSize && (
                            <span className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-amber-200 dark:border-amber-800 font-bold text-slate-800 dark:text-slate-200 text-[11px]">
                              Size {ovSize}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-bold text-[11px]">
                            Lebih +{ov.overQty} pcs (Target {ov.reqQty} · Scan {ov.actualOutQty})
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {ov.batchNoSj} · {ov.invoicePicking}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 font-medium">
                        {ovName}
                        {ovSize ? ` · Size ${ovSize}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Rak: <b className="font-mono">{ov.lokasiPicked}</b> · Picker: <b>{ov.pickerName}</b> —{' '}
                        <span className="font-semibold text-amber-800 dark:text-amber-300">
                          Instruksi: Kembalikan {ov.overQty} pcs ke rak asal dengan scan WA <span className="font-mono">#IN</span>.
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {/* TAB 3: WRONG SKU */}
          {activeTab === 'wrong' && (
            <>
              {wrongSkuAlerts.length === 0 ? (
                <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada temuan salah ambil SKU di luar daftar picking pada batch aktif.
                </div>
              ) : (
                wrongSkuAlerts.map((wr, idx) => {
                  const wrMaster = lookupProductBySku(wr.sku, productCatalog);
                  const wrName = wrMaster.found ? wrMaster.nama_produk : '';
                  const wrSize = wrMaster.size && wrMaster.size !== '-' ? wrMaster.size : '';
                  return (
                    <div
                      key={`${wr.invoicePicking}-${wr.sku}-${idx}`}
                      className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-rose-700 dark:text-rose-300">
                            {wr.sku}
                          </span>
                          {wrSize && (
                            <span className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-rose-200 dark:border-rose-800 font-bold text-slate-800 dark:text-slate-200 text-[11px]">
                              Size {wrSize}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-900/70 text-rose-700 dark:text-rose-300 font-bold text-[11px]">
                            Salah Ambil ×{wr.qty} pcs (Tidak ada di daftar batch)
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {wr.batchNoSj} · {wr.invoicePicking}
                        </span>
                      </div>
                      {wrName && (
                        <div className="text-slate-700 dark:text-slate-300 font-medium">
                          {wrName}
                          {wrSize ? ` · Size ${wrSize}` : ''}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-700 dark:text-slate-300">
                        Diambil dari rak: <b className="font-mono">{wr.lokasi}</b> · Picker: <b>{wr.pickerName}</b> —{' '}
                        <span className="font-bold text-rose-700 dark:text-rose-400">
                          Instruksi: Jangan dipacking! Kembalikan barang ke rak {wr.lokasi} dengan scan WA <span className="font-mono">#IN</span>.
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Total temuan aktif: <b>{totalAlerts}</b> ({groupedShort.length} kurang · {overPickAlerts.length} lebih · {wrongSkuAlerts.length} salah SKU)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWaReport}
              disabled={totalAlerts === 0}
              className="py-2 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 disabled:opacity-50"
            >
              {copiedReport ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              Salin Laporan WA
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 text-white"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
