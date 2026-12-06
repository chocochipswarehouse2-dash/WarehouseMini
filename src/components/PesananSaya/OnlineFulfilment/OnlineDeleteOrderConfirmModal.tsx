import React from 'react';
import { X, Trash2, AlertTriangle, Loader2, ShieldAlert } from 'lucide-react';
import { OnlineOrder } from '../../../services/onlineFulfilmentService';

interface OnlineDeleteOrderConfirmModalProps {
  ordersToDelete: OnlineOrder[];
  marketplaceLabel: string;
  deleting: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const OnlineDeleteOrderConfirmModal: React.FC<OnlineDeleteOrderConfirmModalProps> = ({
  ordersToDelete,
  marketplaceLabel,
  deleting,
  onClose,
  onConfirm,
}) => {
  if (!ordersToDelete.length) return null;

  const isBulk = ordersToDelete.length > 1;

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[88dvh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                {isBulk
                  ? `Hapus ${ordersToDelete.length} Pesanan ${marketplaceLabel}?`
                  : `Hapus Pesanan ${marketplaceLabel}?`}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Hanya berlaku untuk pesanan yang belum masuk batch picking atau riwayat packing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3 text-xs">
          <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed">
              <b>Perhatian:</b> Penghapusan bersifat permanen di database WMS. Jika nomor pesanan ini masih ada di file ekspor <b>Semua Pesanan</b> yang diimpor di lain hari, pesanan dapat masuk ulang sebagai pesanan baru.
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between">
              <span>Daftar Pesanan yang Akan Dihapus</span>
              <span className="font-mono">{ordersToDelete.length} pesanan</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
              {ordersToDelete.map((ord) => (
                <div key={ord.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900 dark:text-white truncate">
                      {ord.order_no}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {ord.recipient_name || '-'} · {ord.courier_name || '-'} · {ord.items.reduce((s, i) => s + (Number(i.qty) || 0), 0)} pcs
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {ord.wms_status === 'preorder' ? 'Pre-order' : 'Siap Diproses'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>Sistem akan memeriksa ulang ke server sebelum menghapus agar pesanan yang baru diproses admin lain tetap aman.</span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="py-2 px-3.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 min-h-[40px]"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="py-2 px-4 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs flex items-center gap-1.5 disabled:opacity-60 min-h-[40px]"
          >
            {deleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Menghapus...
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                Ya, Hapus Permanen
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
