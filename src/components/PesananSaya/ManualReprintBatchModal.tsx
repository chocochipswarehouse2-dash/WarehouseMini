import React, { useMemo, useState } from 'react';
import { X, Printer, Calendar, CheckSquare, Square, Layers, Lock, RefreshCw } from 'lucide-react';
import { ManualShipmentOrder, ManualCourierGroup } from '../../types';
import type { ReprintLocationMode } from '../../services/stockReservationService';
import {
  MANUAL_COURIER_GROUP_LABELS,
  classifyManualCourierGroup,
  getManualDefaultSeqDate,
  isMarketplaceFulfillmentItem,
} from '../../services/gasManualShipment';

export type ManualReprintDocType = 'checklist' | 'picking_sj';

interface BatchSummaryItem {
  batchId: string;
  seqDate: string;
  courierGroup: ManualCourierGroup;
  courierLabel: string;
  seqStart: number;
  seqEnd: number;
  orderCount: number;
  totalPcs: number;
  warehousePcs: number;
  pickingInvoice?: string;
  orders: ManualShipmentOrder[];
}

interface ManualReprintBatchModalProps {
  mode: ManualReprintDocType;
  orders: ManualShipmentOrder[];
  onClose: () => void;
  onConfirmPrint: (
    selectedOrders: ManualShipmentOrder[],
    mode: ManualReprintDocType,
    locationMode?: ReprintLocationMode
  ) => void;
}

export const ManualReprintBatchModal: React.FC<ManualReprintBatchModalProps> = ({
  mode,
  orders,
  onClose,
  onConfirmPrint,
}) => {
  const dateDefaults = useMemo(() => getManualDefaultSeqDate('19:00'), []);
  const yesterdayStr = useMemo(() => {
    const now = new Date();
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yyyy = y.getFullYear();
    const mm = String(y.getMonth() + 1).padStart(2, '0');
    const dd = String(y.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const allBatches = useMemo<BatchSummaryItem[]>(() => {
    const map = new Map<string, ManualShipmentOrder[]>();
    for (const o of orders) {
      if (!o.batch_id && !o.daily_seq_no) continue;
      const g = classifyManualCourierGroup(o);
      const bId = o.batch_id || `MS-BATCH-${o.daily_seq_date || dateDefaults.todayStr}-${g}`;
      if (!map.has(bId)) map.set(bId, []);
      map.get(bId)!.push(o);
    }

    const list: BatchSummaryItem[] = [];
    for (const [batchId, bOrders] of map.entries()) {
      const sorted = [...bOrders].sort((a, b) => (a.daily_seq_no || 0) - (b.daily_seq_no || 0));
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const seqDate = first.daily_seq_date || (first.created_at || '').slice(0, 10) || dateDefaults.todayStr;
      const courierGroup = classifyManualCourierGroup(first);
      let totalPcs = 0;
      let warehousePcs = 0;
      for (const ord of sorted) {
        for (const it of ord.items || []) {
          if (it.item_status === 'sold_out' || it.item_status === 'cancelled') continue;
          const q = Number(it.qty) || 1;
          totalPcs += q;
          if (isMarketplaceFulfillmentItem(it)) warehousePcs += q;
        }
      }
      list.push({
        batchId,
        seqDate,
        courierGroup,
        courierLabel: MANUAL_COURIER_GROUP_LABELS[courierGroup] || first.jasa_kirim || 'Lainnya',
        seqStart: first.daily_seq_no || 1,
        seqEnd: last.daily_seq_no || sorted.length,
        orderCount: sorted.length,
        totalPcs,
        warehousePcs,
        pickingInvoice: sorted.find((o) => o.picking_invoice)?.picking_invoice,
        orders: sorted,
      });
    }

    return list.sort((a, b) => {
      if (a.seqDate !== b.seqDate) return b.seqDate.localeCompare(a.seqDate);
      return a.seqStart - b.seqStart;
    });
  }, [orders, dateDefaults.todayStr]);

  const initialDateFilter = useMemo(() => {
    const hasToday = allBatches.some((b) => b.seqDate === dateDefaults.todayStr);
    if (hasToday) return dateDefaults.todayStr;
    return allBatches[0]?.seqDate || 'ALL';
  }, [allBatches, dateDefaults.todayStr]);

  const [dateFilter, setDateFilter] = useState<string>(initialDateFilter);

  const filteredBatches = useMemo(() => {
    if (dateFilter === 'ALL') return allBatches;
    return allBatches.filter((b) => b.seqDate === dateFilter);
  }, [allBatches, dateFilter]);

  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(
    () => new Set(filteredBatches.map((b) => b.batchId))
  );
  const [reprintLocationMode, setReprintLocationMode] = useState<ReprintLocationMode>('locked');

  const applyDateFilter = (nextDate: string) => {
    setDateFilter(nextDate);
    const nextList = nextDate === 'ALL' ? allBatches : allBatches.filter((b) => b.seqDate === nextDate);
    setSelectedBatchIds(new Set(nextList.map((b) => b.batchId)));
  };

  const toggleBatch = (batchId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const allSelected =
      filteredBatches.length > 0 && filteredBatches.every((b) => selectedBatchIds.has(b.batchId));
    if (allSelected) {
      setSelectedBatchIds(new Set());
    } else {
      setSelectedBatchIds(new Set(filteredBatches.map((b) => b.batchId)));
    }
  };

  const selectedOrders = useMemo(() => {
    const result: ManualShipmentOrder[] = [];
    for (const b of filteredBatches) {
      if (selectedBatchIds.has(b.batchId)) {
        result.push(...b.orders);
      }
    }
    return result;
  }, [filteredBatches, selectedBatchIds]);

  const totalSelectedBatches = useMemo(
    () => filteredBatches.filter((b) => selectedBatchIds.has(b.batchId)).length,
    [filteredBatches, selectedBatchIds]
  );

  const handleConfirm = () => {
    if (selectedOrders.length === 0) return;
    onConfirmPrint(selectedOrders, mode, mode === 'picking_sj' ? reprintLocationMode : undefined);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              {mode === 'checklist'
                ? 'Cetak Ulang Lembar Ceklis Admin A4 (Multi-Batch)'
                : 'Cetak Ulang Surat Jalan Picking A4 (Multi-Batch)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Filter berdasarkan tanggal proses dan centang satu atau beberapa batch untuk dicetak sekaligus.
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

        {/* Filter Tanggal */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 mr-0.5" />
            <button
              type="button"
              onClick={() => applyDateFilter(dateDefaults.todayStr)}
              className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors ${
                dateFilter === dateDefaults.todayStr
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              Hari Ini ({dateDefaults.todayStr.slice(5)})
            </button>
            <button
              type="button"
              onClick={() => applyDateFilter(yesterdayStr)}
              className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors ${
                dateFilter === yesterdayStr
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              Kemarin ({yesterdayStr.slice(5)})
            </button>
            <button
              type="button"
              onClick={() => applyDateFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors ${
                dateFilter === 'ALL'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              Semua Tanggal
            </button>
          </div>

          <input
            type="date"
            value={dateFilter === 'ALL' ? '' : dateFilter}
            onChange={(e) => applyDateFilter(e.target.value || 'ALL')}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-700 dark:text-slate-200"
          />
        </div>

        {/* Sub-bar Pilih Semua */}
        <div className="px-4 sm:px-5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={toggleSelectAllFiltered}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-600"
          >
            {filteredBatches.length > 0 &&
            filteredBatches.every((b) => selectedBatchIds.has(b.batchId)) ? (
              <CheckSquare className="w-4 h-4 text-indigo-600" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            <span>Pilih Semua Batch ({filteredBatches.length})</span>
          </button>
          <span className="text-slate-500 dark:text-slate-400">
            Terpilih: <b>{totalSelectedBatches} batch</b> ({selectedOrders.length} pesanan)
          </span>
        </div>

        {mode === 'picking_sj' && (
          <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 space-y-2 text-xs">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-500" />
              <span>Sumber Lokasi Rak Cetak Ulang</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReprintLocationMode('locked')}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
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
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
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
                  Hitung ulang rak untuk batch PENDING (terpick tetap terkunci).
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Daftar Batch */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2 text-xs">
          {filteredBatches.length === 0 ? (
            <div className="py-10 text-center text-slate-500 dark:text-slate-400 space-y-1">
              <Layers className="w-7 h-7 mx-auto text-slate-400 mb-1" />
              <div className="font-bold text-slate-700 dark:text-slate-200">
                Tidak ada batch pada tanggal ini
              </div>
              <div className="text-[11px]">
                Pilih &ldquo;Semua Tanggal&rdquo; atau tanggal lain untuk melihat riwayat batch.
              </div>
            </div>
          ) : (
            filteredBatches.map((b) => {
              const checked = selectedBatchIds.has(b.batchId);
              return (
                <label
                  key={b.batchId}
                  onClick={() => toggleBatch(b.batchId)}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    checked
                      ? 'border-indigo-500 bg-indigo-50/60 dark:border-indigo-500 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {b.batchId}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-[10.5px]">
                          #{b.seqStart} – #{b.seqEnd}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[10.5px]">
                          {b.courierLabel}
                        </span>
                        {b.pickingInvoice && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono font-bold text-[10px]">
                            Tugas App: {b.pickingInvoice} ✓
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Tanggal Urut: <b className="font-mono">{b.seqDate}</b> · {b.orderCount} pesanan ·{' '}
                        {b.totalPcs} pcs total ({b.warehousePcs} pcs Gudang)
                      </div>
                    </div>
                  </div>
                </label>
              );
            })
          )}
        </div>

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
            onClick={handleConfirm}
            disabled={selectedOrders.length === 0}
            className="py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>
              {mode === 'checklist'
                ? `Cetak Ceklis A4 (${totalSelectedBatches} Batch · ${selectedOrders.length} Pesanan)`
                : `Cetak SJ Picking A4 (${totalSelectedBatches} Batch · ${selectedOrders.length} Pesanan)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
