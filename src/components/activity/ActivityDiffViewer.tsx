import React, { useMemo, useState } from 'react';
import { Download, Loader2, Package, Search, AlertTriangle } from 'lucide-react';
import {
  ActivityDetailSnapshot,
  ActivityLogRecord,
  downloadActivitySnapshotCsv,
  fetchActivityLogDetailSnapshot,
  getActivityFieldLabel,
} from '../../services/activityLogService';

interface ActivityDiffViewerProps {
  row: ActivityLogRecord;
  autoLoadSnapshot?: boolean;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const ActivityDiffViewer: React.FC<ActivityDiffViewerProps> = ({
  row,
  autoLoadSnapshot = false,
  onNotify,
}) => {
  const [snapshot, setSnapshot] = useState<ActivityDetailSnapshot | null>(null);
  const [archivePath, setArchivePath] = useState<string | null>(row.archive_snapshot_path || null);
  const [loadingSnap, setLoadingSnap] = useState(false);
  const [snapLoaded, setSnapLoaded] = useState(false);
  const [snapSearch, setSnapSearch] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);

  const changeEntries = useMemo(() => Object.entries(row.changes || {}), [row.changes]);

  const loadSnapshot = async () => {
    if (loadingSnap || snapLoaded) return;
    setLoadingSnap(true);
    try {
      const res = await fetchActivityLogDetailSnapshot(row);
      setSnapshot(res.detail);
      if (res.archivePath) setArchivePath(res.archivePath);
      setSnapLoaded(true);
    } finally {
      setLoadingSnap(false);
    }
  };

  React.useEffect(() => {
    if (autoLoadSnapshot && (row.has_detail_snapshot || row.archive_snapshot_path) && !snapLoaded && !loadingSnap) {
      void loadSnapshot();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoadSnapshot, row.id]);

  const filteredRows = useMemo(() => {
    if (!snapshot?.rows) return [];
    const q = snapSearch.trim().toLowerCase();
    if (!q) return snapshot.rows;
    return snapshot.rows.filter((item) =>
      Object.values(item).some((v) => String(v ?? '').toLowerCase().includes(q))
    );
  }, [snapshot, snapSearch]);

  const handleExportCsv = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (exportingCsv) return;
    setExportingCsv(true);
    try {
      const res = await downloadActivitySnapshotCsv(row, snapshot);
      onNotify?.(res.message, res.success ? 'success' : 'warning');
    } finally {
      setExportingCsv(false);
    }
  };

  const hasSnapshotInfo = row.has_detail_snapshot || Boolean(archivePath);

  if (changeEntries.length === 0 && !hasSnapshotInfo && !row.stage_from && !row.stage_to) {
    return (
      <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 text-xs text-slate-500 dark:text-slate-400">
        Tidak ada rincian field tambahan untuk kejadian ini.
      </div>
    );
  }

  return (
    <div
      className="mt-2 space-y-2.5"
      onClick={(e) => e.stopPropagation()}
    >
      {(row.stage_from || row.stage_to) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
          <span className="text-slate-500 dark:text-slate-400 font-medium">Perpindahan tahap:</span>
          <span className="font-mono text-slate-600 dark:text-slate-300 line-through decoration-rose-400/70">
            {row.stage_from || 'Awal'}
          </span>
          <span className="text-slate-400">→</span>
          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
            {row.stage_to || '-'}
          </span>
        </div>
      )}

      {changeEntries.length > 0 && (
        <div className="rounded-lg bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2 space-y-1.5">
          {changeEntries.map(([field, [beforeVal, afterVal]]) => (
            <div
              key={field}
              className="grid grid-cols-1 sm:grid-cols-12 gap-1 text-xs items-baseline"
            >
              <span className="sm:col-span-4 text-slate-500 dark:text-slate-400 font-medium">
                {getActivityFieldLabel(field)}
              </span>
              <div className="sm:col-span-8 flex flex-wrap items-center gap-1.5 font-mono tabular-nums break-words">
                <span className="line-through text-rose-600 dark:text-rose-400 opacity-85">
                  {beforeVal}
                </span>
                <span className="text-slate-400">→</span>
                <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                  {afterVal}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {hasSnapshotInfo && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/70">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Package className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>
                {snapshot
                  ? `Daftar Detail (${snapshot.total_rows} baris${snapshot.total_qty ? ` · ${snapshot.total_qty} pcs` : ''})`
                  : 'Daftar Produk / Item Tersimpan'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {!snapLoaded && (
                <button
                  type="button"
                  onClick={() => void loadSnapshot()}
                  disabled={loadingSnap}
                  className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loadingSnap && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>{loadingSnap ? 'Memuat...' : 'Lihat Daftar Produk'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={(e) => void handleExportCsv(e)}
                disabled={exportingCsv}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                {exportingCsv ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                <span>{archivePath ? 'Unduh Lengkap (CSV)' : 'Export CSV'}</span>
              </button>
            </div>
          </div>

          {snapLoaded && snapshot && (
            <div className="p-2.5 space-y-2">
              {snapshot.truncated && (
                <div className="flex items-start gap-2 px-2.5 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Menampilkan {snapshot.rows.length} dari {snapshot.total_rows} baris teratas (qty terbesar).
                    {archivePath
                      ? ' Klik "Unduh Lengkap (CSV)" untuk mengambil seluruh daftar dari arsip.'
                      : ''}
                  </span>
                </div>
              )}

              {snapshot.rows.length > 8 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={snapSearch}
                    onChange={(e) => setSnapSearch(e.target.value)}
                    placeholder="Cari SKU, lokasi, atau nama produk..."
                    className="w-full h-8 pl-8 pr-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              )}

              <div className="overflow-x-auto max-h-64 overflow-y-auto border border-slate-200/70 dark:border-slate-800 rounded-md">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                    <tr>
                      {snapshot.columns.map((col) => (
                        <th
                          key={col.key}
                          className={`px-2.5 py-1.5 font-semibold whitespace-nowrap ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={snapshot.columns.length}
                          className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          Tidak ada item yang cocok dengan pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          {snapshot.columns.map((col) => (
                            <td
                              key={col.key}
                              className={`px-2.5 py-1.5 ${
                                col.align === 'right' ? 'text-right' : 'text-left'
                              } ${col.mono ? 'font-mono tabular-nums whitespace-nowrap' : ''} text-slate-700 dark:text-slate-200`}
                            >
                              {item[col.key] === undefined || item[col.key] === null || item[col.key] === ''
                                ? '-'
                                : String(item[col.key])}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {snapLoaded && !snapshot && (
            <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
              Rincian daftar produk belum tersedia atau sudah dipindahkan ke arsip.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
