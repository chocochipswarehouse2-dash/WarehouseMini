import React, { useState, useMemo } from 'react';
import { X, Printer, CheckSquare, Square, Calendar, Layers, Lock, RefreshCw } from 'lucide-react';
import {
  OnlineOrder,
  CourierGroup,
  COURIER_GROUP_LABELS,
} from '../../../services/onlineFulfilmentService';
import type { ReprintLocationMode } from '../../../services/stockReservationService';

interface OnlineReprintBatchModalProps {
  mode: 'checklist' | 'picking_sj' | 'label_a6';
  orders: OnlineOrder[];
  onClose: () => void;
  onConfirmPrint: (selectedOrders: OnlineOrder[], locationMode?: ReprintLocationMode) => void;
}

interface BatchGroupSummary {
  batchId: string;
  courierGroup: CourierGroup;
  seqDate: string;
  seqStart: number;
  seqEnd: number;
  orders: OnlineOrder[];
  totalPcs: number;
}

const ACCENT_PILL: Record<CourierGroup, string> = {
  INSTAN: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  SAMEDAY: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  JNE: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  SPX_STANDARD: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  LAINNYA: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

function getLocalYmd(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const OnlineReprintBatchModal: React.FC<OnlineReprintBatchModalProps> = ({
  mode,
  orders,
  onClose,
  onConfirmPrint,
}) => {
  const todayStr = useMemo(() => getLocalYmd(0), []);
  const yesterdayStr = useMemo(() => getLocalYmd(-1), []);

  const allBatches = useMemo<BatchGroupSummary[]>(() => {
    const grouped = new Map<string, OnlineOrder[]>();
    for (const o of orders) {
      if (!o.batch_id) continue;
      if (!grouped.has(o.batch_id)) grouped.set(o.batch_id, []);
      grouped.get(o.batch_id)!.push(o);
    }
    const list: BatchGroupSummary[] = [];
    for (const [batchId, groupOrders] of grouped.entries()) {
      const sorted = [...groupOrders].sort((a, b) => (a.daily_seq_no || 0) - (b.daily_seq_no || 0));
      const seqNos = sorted.map((o) => o.daily_seq_no).filter((n): n is number => typeof n === 'number');
      const totalPcs = sorted.reduce(
        (s, o) => s + o.items.reduce((acc, it) => acc + (it.item_type === 'packaging' ? 0 : it.qty), 0),
        0
      );
      list.push({
        batchId,
        courierGroup: sorted[0].courier_group,
        seqDate: sorted[0].daily_seq_date || todayStr,
        seqStart: seqNos.length > 0 ? Math.min(...seqNos) : 1,
        seqEnd: seqNos.length > 0 ? Math.max(...seqNos) : sorted.length,
        orders: sorted,
        totalPcs,
      });
    }
    return list.sort((a, b) => {
      if (a.seqDate !== b.seqDate) return b.seqDate.localeCompare(a.seqDate);
      return a.seqStart - b.seqStart;
    });
  }, [orders, todayStr]);

  const [dateFilter, setDateFilter] = useState<string>(() => {
    const hasToday = allBatches.some((b) => b.seqDate === todayStr);
    return hasToday ? todayStr : 'ALL';
  });

  const visibleBatches = useMemo(() => {
    if (dateFilter === 'ALL') return allBatches;
    return allBatches.filter((b) => b.seqDate === dateFilter);
  }, [allBatches, dateFilter]);

  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    const target = allBatches.some((b) => b.seqDate === todayStr)
      ? allBatches.filter((b) => b.seqDate === todayStr)
      : allBatches;
    for (const b of target) initial.add(b.batchId);
    return initial;
  });
  const [reprintLocationMode, setReprintLocationMode] = useState<ReprintLocationMode>('locked');

  const toggleBatch = (batchId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  const allVisibleSelected =
    visibleBatches.length > 0 && visibleBatches.every((b) => selectedBatchIds.has(b.batchId));

  const toggleSelectAllVisible = () => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleBatches.forEach((b) => next.delete(b.batchId));
      } else {
        visibleBatches.forEach((b) => next.add(b.batchId));
      }
      return next;
    });
  };

  const selectedOrders = useMemo(() => {
    const out: OnlineOrder[] = [];
    for (const b of allBatches) {
      if (selectedBatchIds.has(b.batchId)) {
        out.push(...b.orders);
      }
    }
    return out;
  }, [allBatches, selectedBatchIds]);

  const selectedBatchCount = useMemo(
    () => allBatches.filter((b) => selectedBatchIds.has(b.batchId)).length,
    [allBatches, selectedBatchIds]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90vh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                {mode === 'checklist'
                  ? 'Pilih Batch — Cetak Ulang Lembar Ceklis'
                  : mode === 'label_a6'
                    ? 'Pilih Batch — Cetak Label Paket A6'
                    : 'Pilih Batch — Cetak Ulang SJ Picking'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Bisa memilih 1 atau beberapa batch sekaligus berdasarkan tanggal proses.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          {/* Filter Tanggal Proses */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-500 mr-0.5" />
              <button
                type="button"
                onClick={() => setDateFilter(todayStr)}
                className={`px-2.5 py-1 rounded-lg font-semibold border ${
                  dateFilter === todayStr
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setDateFilter(yesterdayStr)}
                className={`px-2.5 py-1 rounded-lg font-semibold border ${
                  dateFilter === yesterdayStr
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                Kemarin
              </button>
              <button
                type="button"
                onClick={() => setDateFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg font-semibold border ${
                  dateFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                Semua Tanggal
              </button>
              <input
                type="date"
                value={dateFilter === 'ALL' ? '' : dateFilter}
                onChange={(e) => setDateFilter(e.target.value || 'ALL')}
                className="py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
              />
            </div>

            {visibleBatches.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {allVisibleSelected ? 'Batal Pilih Tampil' : `Pilih Semua (${visibleBatches.length})`}
              </button>
            )}
          </div>

          {/* Mode Sumber Lokasi Cetak Ulang khusus SJ Picking */}
          {mode === 'picking_sj' && (
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-500" />
                <span>Sumber Lokasi Rak Cetak Ulang</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReprintLocationMode('locked')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    reprintLocationMode === 'locked'
                      ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-500 text-slate-900 dark:text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Pakai Lokasi Terkunci (Default)</span>
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Sesuai tugas picking &amp; status Dipesan saat ini.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setReprintLocationMode('regenerate')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    reprintLocationMode === 'regenerate'
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-500 text-slate-900 dark:text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Generate Ulang &amp; Update Dipesan</span>
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Hitung ulang rak untuk batch PENDING (batch terpick tetap terkunci).
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Daftar Batch */}
          {visibleBatches.length === 0 ? (
            <div className="py-10 text-center text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
              Belum ada batch picking pada tanggal ini.
            </div>
          ) : (
            <div className="space-y-2">
              {visibleBatches.map((b) => {
                const checked = selectedBatchIds.has(b.batchId);
                return (
                  <div
                    key={b.batchId}
                    onClick={() => toggleBatch(b.batchId)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                      checked
                        ? 'border-indigo-500 ring-1 ring-indigo-500/40 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 text-indigo-600 dark:text-indigo-400 shrink-0">
                        {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                            {b.batchId}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ACCENT_PILL[b.courierGroup]}`}>
                            {COURIER_GROUP_LABELS[b.courierGroup]}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            {b.seqDate}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          No. Urut <b className="font-mono text-slate-700 dark:text-slate-200">#{b.seqStart} – #{b.seqEnd}</b> ·{' '}
                          <b>{b.orders.length}</b> pesanan · <b>{b.totalPcs}</b> pcs
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => onConfirmPrint(selectedOrders, mode === 'picking_sj' ? reprintLocationMode : undefined)}
            disabled={selectedOrders.length === 0}
            className="py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            {mode === 'checklist'
              ? `Cetak Ceklis (${selectedBatchCount} Batch · ${selectedOrders.length} Pesanan)`
              : mode === 'label_a6'
                ? `Cetak Label A6 (${selectedBatchCount} Batch · ${selectedOrders.length} Paket)`
                : `Cetak SJ Picking (${selectedBatchCount} Batch · ${selectedOrders.length} Pesanan)`}
          </button>
        </div>
      </div>
    </div>
  );
};
