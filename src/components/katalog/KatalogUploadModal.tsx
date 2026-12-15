import React, { useState, useEffect } from 'react';
import {
  X,
  UploadCloud,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Cloud,
  Minus,
  Trash2,
  FileSpreadsheet,
} from 'lucide-react';
import { KatalogBatch, KatalogItem } from '../../types';

export interface KatalogUploadQueueItem {
  id: string;
  fileName: string;
  suggestedName: string;
  catalogName: string;
  mode: 'new' | 'replace';
  targetBatchId?: string;
  parsedItems: KatalogItem[];
  status?: 'pending' | 'uploading' | 'done' | 'error';
  statusDetail?: string;
}

interface KatalogUploadModalProps {
  isOpen: boolean;
  isMinimized?: boolean;
  onMinimize?: () => void;
  onClose: () => void;
  queueItems: KatalogUploadQueueItem[];
  existingBatches: KatalogBatch[];
  onConfirmSaveQueue: (items: KatalogUploadQueueItem[]) => Promise<void>;
  isSaving: boolean;
  uploadProgressMsg?: string;
}

export const KatalogUploadModal: React.FC<KatalogUploadModalProps> = ({
  isOpen,
  isMinimized = false,
  onMinimize,
  onClose,
  queueItems,
  existingBatches,
  onConfirmSaveQueue,
  isSaving,
  uploadProgressMsg,
}) => {
  const [draftQueue, setDraftQueue] = useState<KatalogUploadQueueItem[]>([]);
  const [expandedPreviewId, setExpandedPreviewId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && !isSaving) {
      setDraftQueue(queueItems);
      setExpandedPreviewId(queueItems.length === 1 ? queueItems[0]?.id || null : null);
    }
  }, [isOpen, queueItems, isSaving]);

  // Sinkronkan status progres per file dari parent saat upload berjalan
  useEffect(() => {
    if (isSaving && queueItems.length > 0) {
      setDraftQueue((prev) =>
        prev.map((d) => {
          const live = queueItems.find((q) => q.id === d.id);
          return live ? { ...d, status: live.status, statusDetail: live.statusDetail } : d;
        })
      );
    }
  }, [isSaving, queueItems]);

  if (!isOpen || isMinimized) return null;

  const totalProducts = draftQueue.reduce((acc, q) => acc + q.parsedItems.length, 0);
  const totalVariants = draftQueue.reduce(
    (acc, q) => acc + q.parsedItems.reduce((pSum, it) => pSum + (it.variants?.length || 0), 0),
    0
  );
  const totalImages = draftQueue.reduce(
    (acc, q) => acc + q.parsedItems.filter((it) => Boolean(it.image_url)).length,
    0
  );

  const updateQueueRow = (id: string, patch: Partial<KatalogUploadQueueItem>) => {
    setDraftQueue((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const removeQueueRow = (id: string) => {
    setDraftQueue((prev) => prev.filter((q) => q.id !== id));
  };

  const hasInvalidName = draftQueue.some((q) => !q.catalogName.trim());

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftQueue.length === 0 || hasInvalidName || isSaving) return;
    await onConfirmSaveQueue(draftQueue);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 w-full max-w-2xl max-h-[94vh] sm:max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden my-auto">
        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Header (Anti-Collision Flexbox) */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/50 shrink-0">
            <div className="flex items-center gap-3 min-w-[210px] flex-1">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100 truncate">
                  {draftQueue.length > 1
                    ? `Upload Massal ${draftQueue.length} File Katalog`
                    : 'Simpan & Kelompokkan Katalog'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {draftQueue.length > 1
                    ? 'Atur nama katalog atau mode timpa untuk setiap file Excel sebelum diproses.'
                    : `Dari file: ${draftQueue[0]?.fileName || '-'}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {onMinimize && (
                <button
                  type="button"
                  onClick={onMinimize}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  title="Kecilkan jendela dan lanjutkan upload di latar belakang"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>Minimize</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="p-1.5 sm:p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
                title={isSaving ? 'Gunakan Minimize saat proses upload berjalan' : 'Tutup'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
            {/* Ringkasan Total Antrean */}
            <div className="grid grid-cols-4 gap-2 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/80 text-center">
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">File Excel</span>
                <p className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">{draftQueue.length}</p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Produk</span>
                <p className="text-base sm:text-lg font-extrabold text-indigo-600 dark:text-indigo-400">{totalProducts}</p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Varian</span>
                <p className="text-base sm:text-lg font-extrabold text-emerald-600 dark:text-emerald-400">{totalVariants}</p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Foto</span>
                <p className="text-base sm:text-lg font-extrabold text-amber-600 dark:text-amber-400">{totalImages}</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-xs text-emerald-800 dark:text-emerald-200">
              <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="leading-snug">
                <span className="font-bold">Google Drive + Background Upload:</span> Foto otomatis dikompres &amp; disimpan ke Google Drive. Anda dapat klik <strong>Minimize</strong> kapan saja saat proses berjalan.
              </div>
            </div>

            {uploadProgressMsg && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs text-indigo-700 dark:text-indigo-300 font-semibold">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{uploadProgressMsg}</span>
              </div>
            )}

            {/* Daftar File Antrean */}
            <div className="space-y-3">
              {draftQueue.map((qItem, idx) => {
                const imgCount = qItem.parsedItems.filter((it) => Boolean(it.image_url)).length;
                const isExpanded = expandedPreviewId === qItem.id;

                return (
                  <div
                    key={qItem.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-[180px] flex-1">
                        <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {qItem.fileName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {qItem.parsedItems.length} produk · {imgCount} foto
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {qItem.status === 'uploading' && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 text-[10.5px] font-bold inline-flex items-center gap-1">
                            <RefreshCw className="w-3 h-3 animate-spin" />
                            <span>{qItem.statusDetail || 'Mengunggah...'}</span>
                          </span>
                        )}
                        {qItem.status === 'done' && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10.5px] font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Selesai</span>
                          </span>
                        )}
                        {qItem.status === 'error' && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-[10.5px] font-bold inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            <span>{qItem.statusDetail || 'Gagal'}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedPreviewId(isExpanded ? null : qItem.id)}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          {isExpanded ? 'Tutup Preview' : 'Preview'}
                        </button>
                        {draftQueue.length > 1 && !isSaving && (
                          <button
                            type="button"
                            onClick={() => removeQueueRow(qItem.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Keluarkan dari antrean"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className={qItem.mode === 'replace' ? 'sm:col-span-5' : 'sm:col-span-7'}>
                        <div className="h-5 mb-1 flex items-center">
                          <label className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                            Nama Katalog
                          </label>
                        </div>
                        <input
                          type="text"
                          required
                          disabled={isSaving}
                          value={qItem.catalogName}
                          onChange={(e) => updateQueueRow(qItem.id, { catalogName: e.target.value })}
                          placeholder="Contoh: 334"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white disabled:opacity-60"
                        />
                      </div>

                      <div className={qItem.mode === 'replace' ? 'sm:col-span-3' : 'sm:col-span-5'}>
                        <div className="h-5 mb-1 flex items-center">
                          <label className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                            Cara Simpan
                          </label>
                        </div>
                        <select
                          disabled={isSaving}
                          value={qItem.mode}
                          onChange={(e) => {
                            const nextMode = e.target.value as 'new' | 'replace';
                            updateQueueRow(qItem.id, {
                              mode: nextMode,
                              targetBatchId:
                                nextMode === 'replace'
                                  ? qItem.targetBatchId || existingBatches[0]?.id
                                  : undefined,
                            });
                          }}
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-60"
                        >
                          <option value="new">Buat Katalog Baru</option>
                          <option value="replace" disabled={existingBatches.length === 0}>
                            Timpa Katalog Lama
                          </option>
                        </select>
                      </div>

                      {qItem.mode === 'replace' && (
                        <div className="sm:col-span-4">
                          <div className="h-5 mb-1 flex items-center">
                            <label className="text-[10.5px] font-bold uppercase text-amber-700 dark:text-amber-300">
                              Katalog Tujuan
                            </label>
                          </div>
                          <select
                            disabled={isSaving}
                            value={qItem.targetBatchId || existingBatches[0]?.id || ''}
                            onChange={(e) => {
                              const found = existingBatches.find((b) => b.id === e.target.value);
                              updateQueueRow(qItem.id, {
                                targetBatchId: e.target.value,
                                catalogName: found ? found.name : qItem.catalogName,
                              });
                            }}
                            className="w-full h-10 px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-60"
                          >
                            {existingBatches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name} ({b.items.length})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-900/40 p-2 text-xs">
                        {qItem.parsedItems.slice(0, 12).map((it, pIdx) => (
                          <div key={pIdx} className="py-1 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-mono text-slate-400">#{it.nomor || pIdx + 1}</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {it.deskripsi || 'Tanpa Nama'}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500 shrink-0">
                              {it.variants?.length || 0} Varian
                            </span>
                          </div>
                        ))}
                        {qItem.parsedItems.length > 12 && (
                          <div className="py-1 text-center text-[11px] text-slate-400 italic">
                            +{qItem.parsedItems.length - 12} produk lainnya
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between bg-slate-50 dark:bg-slate-800/50 shrink-0 gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer disabled:opacity-40"
            >
              Batal
            </button>
            <div className="flex items-center gap-2 ml-auto">
              {isSaving && onMinimize && (
                <button
                  type="button"
                  onClick={onMinimize}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-xl cursor-pointer"
                >
                  Lanjutkan di Background
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving || draftQueue.length === 0 || hasInvalidName}
                className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer shrink-0"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {draftQueue.length > 1
                        ? `Simpan ${draftQueue.length} Katalog`
                        : `Simpan Katalog "${draftQueue[0]?.catalogName || ''}"`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
