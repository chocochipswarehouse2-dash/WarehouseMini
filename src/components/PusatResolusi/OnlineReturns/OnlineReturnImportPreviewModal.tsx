import React, { useState } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
  PackageX,
  Banknote,
  Loader2,
  Ban,
} from 'lucide-react';
import {
  OnlineReturnImportPreview,
  ReturnImportPreviewEntry,
  RETURN_MARKETPLACE_LABELS,
} from '../../../services/onlineReturnsService';

interface OnlineReturnImportPreviewModalProps {
  preview: OnlineReturnImportPreview;
  saving: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

type PreviewTabKey =
  | 'newlyDeliveredAlerts'
  | 'statusChanged'
  | 'newRefunds'
  | 'newFailedDeliveries'
  | 'cancelledReturns';

export const OnlineReturnImportPreviewModal: React.FC<OnlineReturnImportPreviewModalProps> = ({
  preview,
  saving,
  onClose,
  onConfirm,
}) => {
  const { summary } = preview;
  const defaultTab: PreviewTabKey =
    summary.newlyDeliveredAlerts > 0
      ? 'newlyDeliveredAlerts'
      : summary.statusChanged > 0
        ? 'statusChanged'
        : summary.newRefunds > 0
          ? 'newRefunds'
          : summary.newFailedDeliveries > 0
            ? 'newFailedDeliveries'
            : 'cancelledReturns';

  const [activeCat, setActiveCat] = useState<PreviewTabKey>(defaultTab);

  const categories: Array<{
    key: PreviewTabKey;
    label: string;
    count: number;
    tone: string;
    items: ReturnImportPreviewEntry[];
  }> = [
    {
      key: 'newlyDeliveredAlerts',
      label: 'Terkirim Belum Terima',
      count: summary.newlyDeliveredAlerts,
      tone: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
      items: preview.newlyDeliveredAlerts,
    },
    {
      key: 'statusChanged',
      label: 'Perubahan Status',
      count: summary.statusChanged,
      tone: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      items: preview.statusChanged,
    },
    {
      key: 'newRefunds',
      label: 'Pengembalian Dana Baru',
      count: summary.newRefunds,
      tone: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
      items: preview.newRefunds,
    },
    {
      key: 'newFailedDeliveries',
      label: 'Pengiriman Gagal Baru',
      count: summary.newFailedDeliveries,
      tone: 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300',
      items: preview.newFailedDeliveries,
    },
    {
      key: 'cancelledReturns',
      label: 'Dibatalkan Pembeli',
      count: summary.cancelledReturns,
      tone: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
      items: preview.cancelledReturns,
    },
  ];

  const activeCategory = categories.find((c) => c.key === activeCat) || categories[0];

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                Hasil Baca Data {RETURN_MARKETPLACE_LABELS[preview.marketplace] || preview.marketplace}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                {preview.detectedTypes}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {preview.fileName} · {preview.totalRows.toLocaleString('id-ID')} baris dibaca ·{' '}
              {preview.recordsToUpsert.length} kasus baru/berubah · {summary.unchangedCount} sudah sama
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          {summary.newlyDeliveredAlerts > 0 && (
            <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold">
                  {summary.newlyDeliveredAlerts} paket berstatus Terkirim ke Penjual di kurir, tapi belum diterima fisik di gudang!
                </div>
                <div className="text-[11px] mt-0.5 opacity-90">
                  Data akan otomatis masuk alert prioritas di tab <b>Belum Terima / Sengketa</b> agar admin bisa segera cek fisik paket di gudang.
                </div>
              </div>
            </div>
          )}

          {preview.skippedUnshippedCancelCount > 0 && (
            <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 flex items-center gap-2 text-[11px]">
              <Ban className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                <b>{preview.skippedUnshippedCancelCount} pesanan batal sebelum dikirim</b> (belum bayar / belum punya resi & belum diproses gudang) dilewati otomatis agar daftar Pengiriman Gagal tetap bersih.
              </span>
            </div>
          )}

          {/* Category Filter Chips */}
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const active = activeCategory.key === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setActiveCat(cat.key)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition-all ${
                    active
                      ? `${cat.tone} ring-2 ring-indigo-500/40`
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="font-mono tabular-nums">({cat.count})</span>
                </button>
              );
            })}
          </div>

          {/* Detail List */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {activeCategory.items.length === 0 ? (
              <div className="p-6 text-center text-slate-400">
                Tidak ada data pada kategori ini.
              </div>
            ) : (
              activeCategory.items.map((item) => {
                const snap = item.record.original_order_snapshot;
                const retQty = item.record.return_items.reduce((s, it) => s + it.qty_return, 0);
                return (
                  <div
                    key={item.id}
                    className="p-3 bg-white dark:bg-slate-900 flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.case_type === 'failed_delivery' ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800 text-[10px] font-bold">
                            <PackageX className="w-2.5 h-2.5" /> Gagal Kirim
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 text-[10px] font-bold">
                            <Banknote className="w-2.5 h-2.5" /> Pengembalian Dana
                          </span>
                        )}
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {item.order_no}
                        </span>
                        {item.return_no && item.return_no !== `RTS-${item.order_no}` && (
                          <span className="font-mono text-[10.5px] text-slate-500">
                            · {item.return_no}
                          </span>
                        )}
                        {snap?.found_in_wms && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-bold">
                            Cocok Order WMS ({retQty}/{snap.total_qty} pcs)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        <b>{item.recipient_name}</b> · Resi:{' '}
                        <span className="font-mono">{item.return_tracking_no}</span> ·{' '}
                        {item.marketplace_status || '-'}
                      </div>
                      <div
                        className={`text-[11px] ${
                          item.urgent
                            ? 'text-rose-700 dark:text-rose-300 font-bold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.detail}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Progres penerimaan fisik, QC, & email yang sudah tercatat tetap aman saat pembaruan.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving || preview.recordsToUpsert.length === 0}
              onClick={onConfirm}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Menyimpan...
                </>
              ) : preview.recordsToUpsert.length === 0 ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Semua Data Sudah Terbaru
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" /> Simpan ke WMS ({preview.recordsToUpsert.length})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
