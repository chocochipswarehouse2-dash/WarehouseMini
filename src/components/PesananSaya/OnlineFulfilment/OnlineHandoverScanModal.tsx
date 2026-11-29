import React, { useState, useRef, useEffect, useMemo } from 'react';
import { X, ScanBarcode, Trash2, Printer, AlertTriangle, CheckCircle2, Truck } from 'lucide-react';
import { OnlineOrder, COURIER_GROUP_LABELS } from '../../../services/onlineFulfilmentService';
import { playSuccessBeep, playErrorBeep } from '../../../services/audio';

interface OnlineHandoverScanModalProps {
  allOrders: OnlineOrder[];
  saving: boolean;
  marketplaceLabel?: string;
  onClose: () => void;
  onConfirmHandover: (scannedOrders: OnlineOrder[]) => Promise<void>;
}

export const OnlineHandoverScanModal: React.FC<OnlineHandoverScanModalProps> = ({
  allOrders,
  saving,
  marketplaceLabel = 'Shopee',
  onClose,
  onConfirmHandover,
}) => {
  const [scanInput, setScanInput] = useState('');
  const [scannedIds, setScannedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const orderById = useMemo(() => {
    const map = new Map<string, OnlineOrder>();
    for (const o of allOrders) map.set(o.id, o);
    return map;
  }, [allOrders]);

  const scannedOrders = useMemo(
    () => scannedIds.map((id) => orderById.get(id)).filter((o): o is OnlineOrder => Boolean(o)),
    [scannedIds, orderById]
  );

  const courierSummary = useMemo(() => {
    const counts = new Map<string, { label: string; count: number; pcs: number }>();
    for (const o of scannedOrders) {
      const label = `${COURIER_GROUP_LABELS[o.courier_group]} · ${o.courier_name}`;
      const pcs = o.items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0);
      const prev = counts.get(label);
      if (prev) {
        prev.count += 1;
        prev.pcs += pcs;
      } else {
        counts.set(label, { label, count: 1, pcs });
      }
    }
    return Array.from(counts.values());
  }, [scannedOrders]);

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = scanInput.trim();
    setScanInput('');
    if (!raw) return;

    const cleanUpper = raw.toUpperCase();
    const match = allOrders.find(
      (o) =>
        String(o.tracking_no || '').trim().toUpperCase() === cleanUpper ||
        String(o.order_no || '').trim().toUpperCase() === cleanUpper
    );

    if (!match) {
      playErrorBeep();
      setFeedback({ type: 'err', msg: `Barcode "${raw}" tidak ditemukan pada daftar pesanan ${marketplaceLabel}.` });
      return;
    }

    if (scannedIds.includes(match.id)) {
      playErrorBeep();
      setFeedback({ type: 'err', msg: `Pesanan ${match.order_no} sudah ada di daftar scan.` });
      return;
    }

    if (match.wms_status === 'hold') {
      playErrorBeep();
      setFeedback({ type: 'err', msg: `DITOLAK: Pesanan ${match.order_no} berstatus On Hold (dibatalkan pembeli)!` });
      return;
    }

    if (match.wms_status === 'cancelled' || match.wms_status === 'returned') {
      playErrorBeep();
      setFeedback({ type: 'err', msg: `DITOLAK: Pesanan ${match.order_no} berstatus Batal/Pengembalian.` });
      return;
    }

    if (match.wms_status === 'pending') {
      playErrorBeep();
      setFeedback({ type: 'err', msg: `Pesanan ${match.order_no} masih di Pending ("${match.pending_reason || '-'}"). Aktifkan dulu sebelum serah terima.` });
      return;
    }

    if (match.wms_status === 'handed_over') {
      playErrorBeep();
      setFeedback({ type: 'err', msg: `Pesanan ${match.order_no} sudah tercatat Selesai / Diserahkan.` });
      return;
    }

    playSuccessBeep();
    setScannedIds((prev) => [match.id, ...prev]);
    setFeedback({
      type: 'ok',
      msg: `Masuk daftar: ${match.daily_seq_no ? `#${match.daily_seq_no} · ` : ''}${match.order_no} (${match.courier_name})`,
    });
    inputRef.current?.focus();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92vh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                Scan Serah Terima Paket Kurir
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Scan No. Resi atau No. Pesanan paket siap kirim → pindah ke <b>Menunggu Pickup/Drop</b> + cetak Surat Jalan / Tanda Terima.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 text-xs">
          <form onSubmit={handleScanSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Arahkan scanner ke barcode No. Resi atau No. Pesanan lalu Enter..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              className="py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 text-white font-bold shrink-0"
            >
              Tambah
            </button>
          </form>

          {feedback && (
            <div
              className={`p-2.5 rounded-xl border flex items-center gap-2 ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span className="font-semibold">{feedback.msg}</span>
            </div>
          )}

          {courierSummary.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {courierSummary.map((cs) => (
                <span
                  key={cs.label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                >
                  <Truck className="w-3 h-3 text-slate-500" />
                  {cs.label}: <span className="tabular-nums">{cs.count} paket</span> ({cs.pcs} pcs)
                </span>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold text-slate-800 dark:text-slate-100">
              <span>Daftar Paket Terscan ({scannedOrders.length})</span>
              {scannedOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScannedIds([])}
                  className="text-[11px] text-rose-600 hover:underline font-semibold"
                >
                  Kosongkan
                </button>
              )}
            </div>
            {scannedOrders.length === 0 ? (
              <div className="py-8 text-center text-slate-500 dark:text-slate-400">
                Belum ada paket discan. Scan resi atau nomor pesanan untuk memulai serah terima.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {scannedOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ord.daily_seq_no && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white font-mono text-[10px] font-extrabold">
                            #{ord.daily_seq_no}
                          </span>
                        )}
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {ord.order_no}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {ord.tracking_no || 'Tanpa Resi'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {ord.recipient_name || '-'} · {COURIER_GROUP_LABELS[ord.courier_group]} · {ord.courier_name}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScannedIds((prev) => prev.filter((x) => x !== ord.id))}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 shrink-0"
                      aria-label="Hapus dari daftar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="py-2 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => onConfirmHandover(scannedOrders)}
            disabled={saving || scannedOrders.length === 0}
            className="py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Simpan & Cetak Tanda Terima ({scannedOrders.length})
          </button>
        </div>
      </div>
    </div>
  );
};
