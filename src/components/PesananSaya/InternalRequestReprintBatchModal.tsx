import React, { useMemo, useState } from 'react';
import { X, Printer, Calendar, CheckSquare, Square, Layers, Lock, RefreshCw } from 'lucide-react';
import type { ReprintLocationMode } from '../../services/stockReservationService';
import {
  INTERNAL_COURIER_GROUP_LABELS,
  InternalCourierGroup,
  InternalRequestShipment,
  classifyInternalCourierGroup,
  getInternalDefaultSeqDate,
} from '../../services/internalRequestService';

export type InternalReprintDocType = 'checklist' | 'picking_sj';

interface BatchSummaryItem {
  batchId: string;
  seqDate: string;
  courierGroup: InternalCourierGroup;
  courierLabel: string;
  seqStart: number;
  seqEnd: number;
  orderCount: number;
  totalPcs: number;
  catalogPcs: number;
  pickingInvoice?: string;
  shipments: InternalRequestShipment[];
}

interface InternalRequestReprintBatchModalProps {
  mode: InternalReprintDocType;
  shipments: InternalRequestShipment[];
  onClose: () => void;
  onConfirmPrint: (
    selectedShipments: InternalRequestShipment[],
    mode: InternalReprintDocType,
    locationMode?: ReprintLocationMode
  ) => void;
}

export const InternalRequestReprintBatchModal: React.FC<InternalRequestReprintBatchModalProps> = ({
  mode,
  shipments,
  onClose,
  onConfirmPrint,
}) => {
  const dateDefaults = useMemo(() => getInternalDefaultSeqDate('19:00'), []);
  const yesterdayStr = useMemo(() => {
    const now = new Date();
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yyyy = y.getFullYear();
    const mm = String(y.getMonth() + 1).padStart(2, '0');
    const dd = String(y.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const allBatches = useMemo<BatchSummaryItem[]>(() => {
    const map = new Map<string, InternalRequestShipment[]>();
    for (const s of shipments) {
      if (!s.batch_id && !s.daily_seq_no) continue;
      const g = classifyInternalCourierGroup(s);
      const bId = s.batch_id || `IRQ-BATCH-${s.daily_seq_date || dateDefaults.todayStr}-${g}`;
      if (!map.has(bId)) map.set(bId, []);
      map.get(bId)!.push(s);
    }

    const list: BatchSummaryItem[] = [];
    for (const [batchId, bShips] of map.entries()) {
      const sorted = [...bShips].sort((a, b) => (a.daily_seq_no || 0) - (b.daily_seq_no || 0));
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const seqDate =
        first.daily_seq_date || (first.created_at || '').slice(0, 10) || dateDefaults.todayStr;
      const courierGroup = classifyInternalCourierGroup(first);
      let totalPcs = 0;
      let catalogPcs = 0;
      for (const ord of sorted) {
        for (const it of ord.items || []) {
          if (it.item_status === 'sold_out' || it.item_status === 'cancelled') continue;
          const q = Number(it.qty) || 1;
          totalPcs += q;
          if (it.item_type === 'catalog' && it.sku && it.sku !== 'NON-CATALOG') catalogPcs += q;
        }
      }
      list.push({
        batchId,
        seqDate,
        courierGroup,
        courierLabel: INTERNAL_COURIER_GROUP_LABELS[courierGroup] || first.courier_name || 'Lainnya',
        seqStart: first.daily_seq_no || 1,
        seqEnd: last.daily_seq_no || sorted.length,
        orderCount: sorted.length,
        totalPcs,
        catalogPcs,
        pickingInvoice: sorted.find((o) => o.print_flags?.picking_invoice)?.print_flags?.picking_invoice,
        shipments: sorted,
      });
    }

    return list.sort((a, b) => {
      if (a.seqDate !== b.seqDate) return b.seqDate.localeCompare(a.seqDate);
      return a.seqStart - b.seqStart;
    });
  }, [shipments, dateDefaults.todayStr]);

  const [dateFilter, setDateFilter] = useState<'today' | 'yesterday' | 'all'>('all');
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(
    () => new Set(allBatches.map((b) => b.batchId))
  );
  const [locationMode, setLocationMode] = useState<ReprintLocationMode>('locked');

  const visibleBatches = useMemo(() => {
    if (dateFilter === 'all') return allBatches;
    const target = dateFilter === 'today' ? dateDefaults.todayStr : yesterdayStr;
    return allBatches.filter((b) => b.seqDate === target);
  }, [allBatches, dateFilter, dateDefaults.todayStr, yesterdayStr]);

  const toggleBatch = (batchId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  const toggleAllVisible = () => {
    const allSelected =
      visibleBatches.length > 0 && visibleBatches.every((b) => selectedBatchIds.has(b.batchId));
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (allSelected) visibleBatches.forEach((b) => next.delete(b.batchId));
      else visibleBatches.forEach((b) => next.add(b.batchId));
      return next;
    });
  };

  const selectedList = visibleBatches.filter((b) => selectedBatchIds.has(b.batchId));
  const selectedShipments = selectedList.flatMap((b) => b.shipments);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              {mode === 'checklist'
                ? 'Cetak Ulang Lembar Ceklis Admin A4'
                : 'Cetak Ulang SJ Picking A4 (QR #OUT)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih batch Internal Request yang ingin dicetak ulang.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
          {/* Date Filter & Select All */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'today', label: 'Hari Ini' },
                  { id: 'yesterday', label: 'Kemarin' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDateFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    dateFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleAllVisible}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              {visibleBatches.length > 0 && visibleBatches.every((b) => selectedBatchIds.has(b.batchId))
                ? 'Hapus Pilihan'
                : 'Pilih Semua'}
            </button>
          </div>

          {/* Mode Lokasi Rak */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-2.5 flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Lokasi Rak:</span>
            <button
              type="button"
              onClick={() => setLocationMode('locked')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                locationMode === 'locked'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600'
              }`}
            >
              <Lock className="w-3 h-3" /> Terkunci (Sesuai Tugas Picking)
            </button>
            <button
              type="button"
              onClick={() => setLocationMode('regenerate')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                locationMode === 'regenerate'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600'
              }`}
            >
              <RefreshCw className="w-3 h-3" /> Refresh Stok Live
            </button>
          </div>

          {/* List Batch */}
          {visibleBatches.length === 0 ? (
            <div className="py-10 text-center text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
              <Calendar className="w-6 h-6 mx-auto mb-1 text-slate-400" />
              Belum ada batch yang sudah diproses pada periode ini.
            </div>
          ) : (
            <div className="space-y-1.5">
              {visibleBatches.map((b) => {
                const checked = selectedBatchIds.has(b.batchId);
                return (
                  <button
                    key={b.batchId}
                    type="button"
                    onClick={() => toggleBatch(b.batchId)}
                    className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      checked
                        ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {b.batchId}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                            {b.courierLabel}
                          </span>
                          <span className="font-mono text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400">
                            #{b.seqStart}–#{b.seqEnd}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Tgl {b.seqDate} · {b.orderCount} paket · {b.catalogPcs} pcs jualan ({b.totalPcs} pcs total)
                          {b.pickingInvoice ? ` · Picking: ${b.pickingInvoice}` : ''}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={selectedShipments.length === 0}
            onClick={() => onConfirmPrint(selectedShipments, mode, locationMode)}
            className="py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak {selectedList.length} Batch ({selectedShipments.length} Paket)
          </button>
        </div>
      </div>
    </div>
  );
};
