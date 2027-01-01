import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Clock, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { UserSession } from '../../types';
import { canAccessActivityLog, canAccessModuleActivityDrawer } from '../../services/permissions';
import {
  ActivityActionType,
  ActivityLogRecord,
  ActivityModuleKey,
  fetchActivityLogs,
  getActivityActionMeta,
  getActivityModuleMeta,
} from '../../services/activityLogService';
import { ActivityDiffViewer } from './ActivityDiffViewer';

export interface ActivityHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  session: UserSession | null;
  module: ActivityModuleKey | 'all';
  title?: string;
  onOpenGlobalLog?: () => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function formatWibDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    const dt = d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      timeZone: 'Asia/Jakarta',
    });
    const tm = d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });
    return `${dt} · ${tm}`;
  } catch {
    return iso;
  }
}

export const ActivityHistoryDrawer: React.FC<ActivityHistoryDrawerProps> = ({
  isOpen,
  onClose,
  session,
  module,
  title,
  onOpenGlobalLog,
  onNotify,
}) => {
  const allowed = canAccessModuleActivityDrawer(session);
  const canOpenFull = canAccessActivityLog(session);

  const [rows, setRows] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<'all' | 'status' | 'update' | 'critical'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [source, setSource] = useState<'supabase_b' | 'fallback'>('supabase_b');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 320);
    return () => clearTimeout(t);
  }, [search]);

  const fetchList = async (append: boolean, forceRefresh = false) => {
    if (!allowed || !isOpen) return;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    try {
      const actionFilter: ActivityActionType | 'all' =
        quickFilter === 'status' ? 'status' : quickFilter === 'update' ? 'update' : 'all';
      const res = await fetchActivityLogs(
        {
          module,
          action: actionFilter,
          criticalOnly: quickFilter === 'critical',
          search: debouncedSearch || undefined,
          cursorCreatedAt: append ? nextCursor || undefined : undefined,
          limit: 30,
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
    if (!isOpen || !allowed) return;
    void fetchList(false, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, allowed, module, quickFilter, debouncedSearch]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !allowed) return null;

  const moduleLabel = title || (module === 'all' ? 'Semua Modul' : getActivityModuleMeta(module).label);

  const drawerNode = (
    <div
      className="fixed inset-0 z-[120] flex flex-col justify-end sm:flex-row sm:justify-end bg-slate-950/40 dark:bg-slate-950/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Riwayat ${moduleLabel}`}
    >
      <div
        className="w-full h-[88dvh] sm:h-full sm:max-w-lg rounded-t-2xl sm:rounded-t-none sm:rounded-l-xl bg-white dark:bg-slate-900 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        style={{ boxShadow: 'var(--wms-shadow-popover, 0 18px 42px -12px rgba(15, 23, 42, 0.25))' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="flex sm:hidden justify-center pt-2 pb-1 shrink-0">
          <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Riwayat · {moduleLabel}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Dimuat saat dibuka · {source === 'fallback' ? 'Penyimpanan sementara' : 'Aktif'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void fetchList(false, true)}
              disabled={loading}
              title="Muat ulang"
              aria-label="Muat ulang riwayat"
              className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup riwayat"
              className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & quick chips */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode dokumen, pelaku, atau ringkasan..."
              className="w-full h-9 sm:h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {([
              ['all', 'Semua'],
              ['status', 'Ubah Status'],
              ['update', 'Edit Data'],
              ['critical', 'Hapus & Kritis'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setQuickFilter(val)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                  quickFilter === val
                    ? val === 'critical'
                      ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                      : 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body list */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {loading && rows.length === 0 ? (
            <div className="px-4 py-12 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memuat riwayat...</span>
            </div>
          ) : rows.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada aktivitas yang cocok di modul ini.
            </div>
          ) : (
            rows.map((item) => {
              const isExp = expandedId === item.id;
              const actionMeta = getActivityActionMeta(item.action);
              const badgeClass =
                item.severity === 'critical' || item.action === 'delete'
                  ? 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50'
                  : actionMeta.tone === 'warning'
                  ? 'border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800';
              return (
                <div
                  key={item.id}
                  onClick={() => setExpandedId(isExp ? null : item.id)}
                  className="px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.entity_id}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {formatWibDateTime(item.created_at)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                      {actionMeta.label}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.actor_name} · {item.actor_role}
                    </span>
                    {item.has_detail_snapshot && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                        Ada daftar produk
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 mt-1 leading-snug">
                    {item.summary}
                  </p>
                  {isExp && (
                    <ActivityDiffViewer
                      row={item}
                      autoLoadSnapshot={item.has_detail_snapshot}
                      onNotify={onNotify}
                    />
                  )}
                </div>
              );
            })
          )}

          {hasMore && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => void fetchList(true, false)}
                disabled={loadingMore}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{loadingMore ? 'Memuat...' : 'Muat Lebih Banyak'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-2 shrink-0 pb-[calc(10px+env(safe-area-inset-bottom))] sm:pb-2.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Klik baris untuk lihat detail
          </span>
          {canOpenFull && onOpenGlobalLog && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGlobalLog();
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              <span>Pusat Log Aktivitas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(drawerNode, document.body) : drawerNode;
};
