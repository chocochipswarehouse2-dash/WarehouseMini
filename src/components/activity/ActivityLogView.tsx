import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Download,
  Filter,
  LayoutGrid,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { UserSession } from '../../types';
import { canAccessActivityLog, canViewHrActivityLog } from '../../services/permissions';
import {
  ACTIVITY_LOGS_SQL_SETUP_HINT,
  ActivityActionType,
  ActivityLogRecord,
  ActivityModuleKey,
  exportActivityLogsSummaryCsv,
  fetchActivityLogs,
  getActivityActionMeta,
  getActivityModuleMeta,
  getAllActivityActions,
  getAllActivityModules,
} from '../../services/activityLogService';
import { PageInfoButton } from '../common/PageInfoButton';
import { ResponsiveSelect, ResponsiveSelectOption } from '../common/ResponsiveSelect';
import { ActivityDiffViewer } from './ActivityDiffViewer';

export interface ActivityLogViewProps {
  session: UserSession | null;
  onShowToast?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  isActivePage?: boolean;
}

function formatWibDateTime(iso: string): { date: string; time: string } {
  try {
    const d = new Date(iso);
    const date = d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      timeZone: 'Asia/Jakarta',
    });
    const time = d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });
    return { date, time };
  } catch {
    return { date: iso.slice(0, 10), time: '' };
  }
}

function computeDateFromPreset(preset: string): string | undefined {
  const now = new Date();
  const days = preset === 'today' ? 0 : preset === '7d' ? 7 : preset === '30d' ? 30 : preset === '90d' ? 90 : -1;
  if (days < 0) return undefined;
  const target = new Date(now.getTime() - days * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
  return parts;
}

export const ActivityLogView: React.FC<ActivityLogViewProps> = ({
  session,
  onShowToast,
}) => {
  const hasAccess = canAccessActivityLog(session);
  const allowHrLogs = canViewHrActivityLog(session);

  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [rangePreset, setRangePreset] = useState<string>('30d');
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const [rows, setRows] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [source, setSource] = useState<'supabase_b' | 'fallback'>('supabase_b');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const moduleOptions = useMemo<ResponsiveSelectOption[]>(() => {
    const base = getAllActivityModules()
      .filter((m) => allowHrLogs || m.key !== 'hr')
      .map((m) => ({ value: m.key, label: m.label, shortLabel: m.shortLabel }));
    return [{ value: 'all', label: 'Semua Modul', shortLabel: 'Modul' }, ...base];
  }, [allowHrLogs]);

  const actionOptions = useMemo<ResponsiveSelectOption[]>(() => {
    const base = getAllActivityActions().map((a) => ({
      value: a.key,
      label: a.label,
      shortLabel: a.label,
    }));
    return [{ value: 'all', label: 'Semua Aksi', shortLabel: 'Aksi' }, ...base];
  }, []);

  const rangeOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      { value: 'today', label: 'Hari Ini', shortLabel: 'Hari Ini' },
      { value: '7d', label: '7 Hari Terakhir', shortLabel: '7 Hari' },
      { value: '30d', label: '30 Hari Terakhir', shortLabel: '30 Hari' },
      { value: '90d', label: '90 Hari Terakhir', shortLabel: '90 Hari' },
      { value: 'all', label: 'Semua Tersedia', shortLabel: 'Semua' },
    ],
    []
  );

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const loadData = async (append: boolean, forceRefresh = false) => {
    if (!hasAccess) return;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetchActivityLogs(
        {
          module: moduleFilter as ActivityModuleKey | 'all',
          action: actionFilter as ActivityActionType | 'all',
          criticalOnly,
          search: debouncedSearch || undefined,
          dateFrom: computeDateFromPreset(rangePreset),
          cursorCreatedAt: append ? nextCursor || undefined : undefined,
          limit: 35,
          forceRefresh,
        },
        session
      );
      setSource(res.source);
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
      setRows((prev) => (append ? [...prev, ...res.items] : res.items));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!hasAccess) return;
    void loadData(false, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAccess, moduleFilter, actionFilter, rangePreset, criticalOnly, debouncedSearch]);

  if (!hasAccess) {
    return (
      <div className="p-6 max-w-lg mx-auto mt-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-2">
        <div className="w-10 h-10 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Akses Dibatasi</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Halaman Log Aktivitas sementara hanya dibuka untuk akun Warehouse &amp; Admin Warehouse. Hubungi pengelola sistem untuk penambahan akses manual.
        </p>
      </div>
    );
  }

  const activeFilterCount =
    (moduleFilter !== 'all' ? 1 : 0) +
    (actionFilter !== 'all' ? 1 : 0) +
    (rangePreset !== '30d' ? 1 : 0) +
    (criticalOnly ? 1 : 0);

  return (
    <div className="w-full max-w-full space-y-3 p-3 sm:p-4 pb-[calc(140px+env(safe-area-inset-bottom))] lg:pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-[220px] flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Clock className="w-5 h-5 text-slate-600 dark:text-slate-300 shrink-0" />
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Log Aktivitas
            </h1>
            <PageInfoButton title="Tentang Log Aktivitas">
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  Mencatat seluruh perubahan data, perpindahan status, persetujuan, hapus, dan ringkasan batch di semua modul WMS.
                </p>
                <p>
                  Scan barcode per-SKU tetap tercatat di <strong>Mutasi &amp; Log Stok</strong> agar penyimpanan tetap ringan.
                </p>
                <p>
                  Akses default dibatasi khusus <strong>Warehouse &amp; Admin Warehouse</strong>. Izin akun lain dapat diatur manual lewat Pengaturan Pengguna.
                </p>
              </div>
            </PageInfoButton>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {rows.length} kejadian tampil · {allowHrLogs ? 'Termasuk log HR' : 'Log HR disembunyikan'} ·{' '}
            {source === 'fallback' ? 'Penyimpanan sementara' : 'Supabase B aktif'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              if (!rows.length) {
                onShowToast?.('Belum ada baris log untuk diekspor.', 'warning');
                return;
              }
              exportActivityLogsSummaryCsv(rows);
              onShowToast?.(`Berhasil mengekspor ${rows.length} baris log.`, 'success');
            }}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void loadData(false, true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {source === 'fallback' && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Mode penyimpanan sementara sedang aktif (maks 500 log terbaru). Jalankan file{' '}
            <code className="font-mono">{ACTIVITY_LOGS_SQL_SETUP_HINT}</code> di Supabase B untuk kapasitas penuh &amp; pencarian cepat.
          </span>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode dokumen, pelaku, atau ringkasan..."
            className="w-full h-9 sm:h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        {/* Desktop inline filters */}
        <div className="hidden sm:flex items-center gap-2 flex-wrap">
          <ResponsiveSelect
            options={moduleOptions}
            value={moduleFilter}
            onChange={setModuleFilter}
            ariaLabel="Filter Modul"
            title="Pilih Modul"
            size="sm"
            defaultValue="all"
            desktopWidth={240}
          />
          <ResponsiveSelect
            options={actionOptions}
            value={actionFilter}
            onChange={setActionFilter}
            ariaLabel="Filter Aksi"
            title="Pilih Jenis Aksi"
            size="sm"
            defaultValue="all"
            desktopWidth={220}
          />
          <ResponsiveSelect
            options={rangeOptions}
            value={rangePreset}
            onChange={setRangePreset}
            ariaLabel="Filter Periode"
            title="Pilih Periode"
            size="sm"
            defaultValue="30d"
            desktopWidth={200}
          />
          <button
            type="button"
            onClick={() => setCriticalOnly((prev) => !prev)}
            className={`h-8 px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              criticalOnly
                ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Hanya Hapus &amp; Kritis
          </button>
        </div>

        {/* Mobile filter button */}
        <button
          type="button"
          onClick={() => setIsMobileFilterOpen(true)}
          className="sm:hidden inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Filter className="w-3.5 h-3.5" />
          <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>

        {/* 2-Mode Switcher */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 ml-auto">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            title="Mode Tabel"
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'table'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Tabel</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('card')}
            title="Mode Kartu"
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'card'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Kartu</span>
          </button>
        </div>
      </div>

      {/* Results Container */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {loading && rows.length === 0 ? (
          <div className="px-4 py-14 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat log aktivitas...</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-4 py-14 text-center space-y-1">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Belum ada aktivitas yang cocok dengan filter saat ini.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Setiap perubahan baru, edit, perpindahan status, approve, atau hapus akan muncul otomatis di sini.
            </p>
          </div>
        ) : viewMode === 'card' ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((row) => {
              const isExp = expandedId === row.id;
              const dt = formatWibDateTime(row.created_at);
              const actionMeta = getActivityActionMeta(row.action);
              const modMeta = getActivityModuleMeta(row.module);
              const badgeClass =
                row.severity === 'critical' || row.action === 'delete'
                  ? 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50'
                  : actionMeta.tone === 'warning'
                  ? 'border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800';
              return (
                <div
                  key={row.id}
                  onClick={() => setExpandedId(isExp ? null : row.id)}
                  className="px-3.5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100">
                        {row.entity_id}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                        {actionMeta.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {modMeta.shortLabel}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {dt.date} · {dt.time}
                    </span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 mt-1 leading-snug">
                    {row.summary}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {row.actor_name} · {row.actor_role}
                    </span>
                    {row.has_detail_snapshot && (
                      <span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                        Ada daftar produk
                      </span>
                    )}
                  </div>
                  {isExp && (
                    <ActivityDiffViewer
                      row={row}
                      autoLoadSnapshot={row.has_detail_snapshot}
                      onNotify={onShowToast}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Waktu</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Pelaku</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Modul</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Aksi</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Dokumen</th>
                  <th className="px-3.5 py-2.5">Ringkasan</th>
                  <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {rows.map((row) => {
                  const isExp = expandedId === row.id;
                  const dt = formatWibDateTime(row.created_at);
                  const actionMeta = getActivityActionMeta(row.action);
                  const modMeta = getActivityModuleMeta(row.module);
                  const badgeClass =
                    row.severity === 'critical' || row.action === 'delete'
                      ? 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50'
                      : actionMeta.tone === 'warning'
                      ? 'border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800';
                  return (
                    <React.Fragment key={row.id}>
                      <tr
                        onClick={() => setExpandedId(isExp ? null : row.id)}
                        className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-3.5 py-2.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          <div>{dt.date}</div>
                          <div>{dt.time}</div>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {row.actor_name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.actor_role}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {modMeta.shortLabel}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                            {actionMeta.label}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {row.entity_id}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-800 dark:text-slate-200 max-w-md">
                          <div className="line-clamp-2">{row.summary}</div>
                          {row.has_detail_snapshot && (
                            <span className="inline-block mt-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                              Termasuk daftar produk / item
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                            {isExp ? 'Tutup' : 'Lihat'}
                          </span>
                        </td>
                      </tr>
                      {isExp && (
                        <tr>
                          <td colSpan={7} className="px-3.5 pb-3 bg-white dark:bg-slate-900">
                            <ActivityDiffViewer
                              row={row}
                              autoLoadSnapshot={row.has_detail_snapshot}
                              onNotify={onShowToast}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {hasMore && (
          <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-center">
            <button
              type="button"
              onClick={() => void loadData(true, false)}
              disabled={loadingMore}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{loadingMore ? 'Memuat...' : 'Muat Lebih Banyak'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Mobile Filter Bottom Sheet */}
      {isMobileFilterOpen && (
        <div
          className="fixed inset-0 z-[125] sm:hidden flex flex-col justify-end bg-slate-950/45"
          onClick={() => setIsMobileFilterOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-4 space-y-3 pb-[calc(18px+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Filter Log Aktivitas</h3>
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Modul</div>
                <ResponsiveSelect
                  options={moduleOptions}
                  value={moduleFilter}
                  onChange={setModuleFilter}
                  ariaLabel="Filter Modul"
                  title="Pilih Modul"
                  size="md"
                  className="w-full"
                />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Jenis Aksi</div>
                <ResponsiveSelect
                  options={actionOptions}
                  value={actionFilter}
                  onChange={setActionFilter}
                  ariaLabel="Filter Aksi"
                  title="Pilih Jenis Aksi"
                  size="md"
                  className="w-full"
                />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Periode</div>
                <ResponsiveSelect
                  options={rangeOptions}
                  value={rangePreset}
                  onChange={setRangePreset}
                  ariaLabel="Filter Periode"
                  title="Pilih Periode"
                  size="md"
                  className="w-full"
                />
              </div>
              <button
                type="button"
                onClick={() => setCriticalOnly((prev) => !prev)}
                className={`w-full h-10 rounded-lg border text-xs font-semibold transition-colors ${
                  criticalOnly
                    ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {criticalOnly ? '✓ Hanya Hapus & Kritis' : 'Hanya Hapus & Kritis'}
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setModuleFilter('all');
                  setActionFilter('all');
                  setRangePreset('30d');
                  setCriticalOnly(false);
                }}
                className="flex-1 h-10 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="flex-1 h-10 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
