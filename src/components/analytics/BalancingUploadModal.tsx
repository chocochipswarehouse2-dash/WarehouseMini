import React, { useState, useRef } from 'react';
import { X, Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Loader2, Database, ShieldCheck } from 'lucide-react';
import {
  AnalyticsSourcePackRow,
  AnalyticsSnapshotMeta,
  uploadDealposCsvsAndRecalculate,
  uploadPrecomputedBalancingJson,
} from '../../services/balancingAnalyticsService';
import {
  BalancingCoreSnapshot,
  BalancingHeavySnapshot,
  BalancingSkuHistoryMap,
} from '../../utils/balancingAnalyticsEngine';

interface BalancingUploadModalProps {
  actorName: string;
  sourcePacks: AnalyticsSourcePackRow[];
  onClose: () => void;
  onSuccess: (payload: {
    meta: AnalyticsSnapshotMeta;
    core: BalancingCoreSnapshot;
    heavy: BalancingHeavySnapshot;
    history: BalancingSkuHistoryMap;
    summaryMsg: string;
  }) => void;
}

export const BalancingUploadModal: React.FC<BalancingUploadModalProps> = ({
  actorName,
  sourcePacks,
  onClose,
  onSuccess,
}) => {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilesSelected = (list: FileList | null) => {
    if (!list) return;
    const valid = Array.from(list).filter((f) => {
      const n = f.name.toLowerCase();
      return n.endsWith('.csv') || n.endsWith('.json');
    });
    if (valid.length === 0) {
      setErrorMsg('Pilih file .csv DealPOS (Inventory / Outbound / Transfer) atau balancing_analytics_data.json.');
      return;
    }
    setErrorMsg('');
    setSelectedFiles(valid);
  };

  const handleUploadAndCompute = async () => {
    if (!selectedFiles.length || isProcessing) return;
    setIsProcessing(true);
    setErrorMsg('');
    try {
      const jsonFile = selectedFiles.find((f) => f.name.toLowerCase().endsWith('.json'));
      if (jsonFile && selectedFiles.length === 1) {
        const text = await jsonFile.text();
        const res = await uploadPrecomputedBalancingJson(text, actorName, setProgressMsg);
        onSuccess({
          ...res,
          summaryMsg: `Snapshot JSON (${jsonFile.name}) terkompres & terunggah ke Supabase C.`,
        });
        return;
      }

      const csvFiles = selectedFiles.filter((f) => f.name.toLowerCase().endsWith('.csv'));
      if (csvFiles.length === 0) {
        throw new Error('Tidak ada file CSV yang valid untuk dihitung.');
      }

      const res = await uploadDealposCsvsAndRecalculate(csvFiles, actorName, setProgressMsg);
      onSuccess({
        meta: res.meta,
        core: res.core,
        heavy: res.heavy,
        history: res.history,
        summaryMsg: res.uploadedSummary,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses file analisa.');
    } finally {
      setIsProcessing(false);
    }
  };

  const totalRawMb = sourcePacks.reduce((s, p) => s + (Number(p.raw_bytes) || 0), 0) / 1024 / 1024;
  const totalGzMb = sourcePacks.reduce((s, p) => s + (Number(p.compressed_bytes) || 0), 0) / 1024 / 1024;

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Upload Data DealPOS (Terkompres Otomatis)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              CSV Outbound & Transfer dihitung per bulan, lalu dikompres Gzip (~99% lebih hemat) ke Supabase C.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {/* Anti-Duplicate Guarantee Banner */}
          <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-start gap-2.5 text-emerald-950 dark:text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-[11px] leading-relaxed">
              <div className="font-extrabold">Pembaruan Cerdas Anti-Duplikat & Deteksi Outlet Otomatis</div>
              <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                <li><b>Inventory</b>: selalu mengganti snapshot stok terbaru (tidak pernah menduplikasi SKU walau file diunggah ulang).</li>
                <li><b>Outbound & Transfer</b>: mengecek tanggal yang sudah tersimpan di Supabase C — tanggal lama di luar file tetap dijaga, tanggal yang tumpang-tindih diperbarui (bukan ditambah ganda), dan tanggal baru ditambahkan.</li>
                <li><b>Outlet Baru</b>: toko/cabang baru di kolom CSV DealPOS langsung terdeteksi & masuk perhitungan.</li>
              </ul>
            </div>
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilesSelected(e.dataTransfer.files);
            }}
            onClick={() => !isProcessing && fileInputRef.current?.click()}
            className="border-2 border-dashed border-indigo-300 dark:border-indigo-700 hover:border-indigo-500 rounded-2xl p-6 text-center bg-indigo-50/40 dark:bg-indigo-950/20 cursor-pointer transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".csv,.json"
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <Upload className="w-8 h-8 text-indigo-600 dark:text-indigo-400 mx-auto mb-2" />
            <div className="font-bold text-sm text-slate-900 dark:text-white">
              Klik atau seret beberapa file CSV DealPOS sekaligus
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Mendukung <b>Inventory Page 1 & 2</b>, <b>Detail Outbound</b>, <b>Detail Transfer Order</b>, atau langsung <b>balancing_analytics_data.json</b>.
            </p>
          </div>

          {selectedFiles.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {selectedFiles.map((f) => (
                <div key={f.name} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-mono font-bold truncate">{f.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {(f.size / 1024 / 1024).toFixed(2)} MB
                  </span>
                </div>
              ))}
            </div>
          )}

          {progressMsg && (
            <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/40 flex items-center gap-2 text-indigo-800 dark:text-indigo-200 font-semibold">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{progressMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 flex items-center gap-2 text-rose-800 dark:text-rose-200 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Stored Monthly Packs Status */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-slate-500" />
                Paket Bulanan Tersimpan di Supabase C ({sourcePacks.length})
              </span>
              {sourcePacks.length > 0 && (
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  {totalRawMb.toFixed(1)} MB → {totalGzMb.toFixed(2)} MB Gzip
                </span>
              )}
            </div>
            {sourcePacks.length === 0 ? (
              <div className="p-3 text-center text-slate-400">
                Belum ada paket bulanan terunggah di Supabase C.
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {sourcePacks.map((p) => {
                  const s = p.summary_json || {};
                  const rangeStr = s.minDate && s.maxDate ? `${s.minDate} s/d ${s.maxDate}` : '';
                  const updStr = p.updated_at ? new Date(p.updated_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
                  return (
                    <div key={p.id} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="font-mono font-bold">{p.id}</span>
                        <span className="text-slate-500">{p.row_count.toLocaleString('id-ID')} entri</span>
                        {rangeStr && <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400">({rangeStr})</span>}
                      </div>
                      <div className="font-mono text-slate-500 shrink-0 text-right">
                        <span>{(p.raw_bytes / 1024).toFixed(0)} KB → {(p.compressed_bytes / 1024).toFixed(1)} KB</span>
                        {updStr && <span className="ml-1.5 text-[10px] text-slate-400">· {updStr}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleUploadAndCompute}
            disabled={isProcessing || selectedFiles.length === 0}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>Proses, Kompres & Simpan ke Supabase C</span>
          </button>
        </div>
      </div>
    </div>
  );
};
