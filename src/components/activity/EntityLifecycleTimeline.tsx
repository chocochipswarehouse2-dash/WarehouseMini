import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Loader2, RefreshCw } from 'lucide-react';
import { UserSession } from '../../types';
import { canAccessModuleActivityDrawer } from '../../services/permissions';
import {
  ActivityLogRecord,
  fetchEntityActivityLogs,
  getActivityActionMeta,
} from '../../services/activityLogService';
import { ActivityDiffViewer } from './ActivityDiffViewer';

export interface EntityLifecycleTimelineProps {
  entityId: string;
  entityType?: string;
  session: UserSession | null;
  title?: string;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function formatWibTime(iso: string): { time: string; date: string } {
  try {
    const d = new Date(iso);
    const time = d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });
    const date = d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      timeZone: 'Asia/Jakarta',
    });
    return { time, date };
  } catch {
    return { time: '--:--', date: '' };
  }
}

function formatDurationDiff(prevIso: string, currIso: string): string {
  const diffMin = Math.max(0, Math.round((new Date(currIso).getTime() - new Date(prevIso).getTime()) / 60000));
  if (diffMin < 1) return '<1 mnt';
  if (diffMin < 60) return `+${diffMin} mnt`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `+${h}j ${m}m` : `+${h}j`;
}

export const EntityLifecycleTimeline: React.FC<EntityLifecycleTimelineProps> = ({
  entityId,
  entityType,
  session,
  title = 'Riwayat Perubahan',
  onNotify,
}) => {
  const allowed = canAccessModuleActivityDrawer(session);
  const [rows, setRows] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'status' | 'update'>('all');

  const load = async () => {
    if (!allowed || !entityId) return;
    setLoading(true);
    try {
      const res = await fetchEntityActivityLogs(entityId, session, entityType);
      setRows(res.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allowed && entityId) {
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, entityId, entityType]);

  const lifecycleSteps = useMemo(() => {
    const asc = [...rows]
      .filter((r) => Boolean(r.stage_to))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const dedup: Array<{ label: string; created_at: string; actor: string; delta: string }> = [];
    for (const ev of asc) {
      const lbl = String(ev.stage_to || '').trim();
      if (!lbl) continue;
      const last = dedup[dedup.length - 1];
      if (last && last.label.toLowerCase() === lbl.toLowerCase()) continue;
      dedup.push({
        label: lbl,
        created_at: ev.created_at,
        actor: ev.actor_name || ev.actor_username,
        delta: last ? formatDurationDiff(last.created_at, ev.created_at) : 'Mulai',
      });
    }
    return dedup;
  }, [rows]);

  const filtered = useMemo(() => {
    if (filterMode === 'all') return rows;
    if (filterMode === 'status') return rows.filter((r) => r.action === 'status' || r.action === 'approve');
    return rows.filter((r) => r.action !== 'status');
  }, [rows, filterMode]);

  if (!allowed) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            {title}
          </span>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {entityId}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {(['all', 'status', 'update'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setFilterMode(m)}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                filterMode === m
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {m === 'all' ? 'Semua' : m === 'status' ? 'Status' : 'Edit'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            title="Muat ulang riwayat"
            className="w-7 h-7 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {lifecycleSteps.length > 0 && (
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 overflow-x-auto no-scrollbar">
          <div className="flex items-start min-w-[460px]">
            {lifecycleSteps.map((step, idx) => {
              const { time } = formatWibTime(step.created_at);
              const isLast = idx === lifecycleSteps.length - 1;
              return (
                <div key={`${step.label}-${idx}`} className="flex-1 flex items-start min-w-[96px]">
                  <div className="flex flex-col items-center shrink-0">
                    <span
                      className={`w-3 h-3 rounded-full ${
                        isLast ? 'bg-emerald-500' : 'bg-indigo-500'
                      } ring-4 ring-white dark:ring-slate-900`}
                    />
                    <div className="mt-1.5 text-center px-1">
                      <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        {step.label}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                        {time}
                      </div>
                      <div className="font-mono tabular-nums text-[10px] text-slate-400">
                        {step.delta}
                      </div>
                    </div>
                  </div>
                  {!isLast && (
                    <div className="flex-1 h-0.5 mt-1.5 mx-1 rounded bg-indigo-500/30" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="px-4 py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Memuat riwayat dokumen...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Belum ada catatan perubahan untuk dokumen ini.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
          {filtered.map((ev) => {
            const { time, date } = formatWibTime(ev.created_at);
            const actionMeta = getActivityActionMeta(ev.action);
            const dotClass =
              ev.severity === 'critical' || ev.action === 'delete'
                ? 'bg-rose-500'
                : ev.severity === 'warning'
                ? 'bg-amber-500'
                : 'bg-indigo-500';
            const badgeClass =
              ev.severity === 'critical' || ev.action === 'delete'
                ? 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50'
                : actionMeta.tone === 'warning'
                ? 'border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800';
            return (
              <div key={ev.id} className="px-3.5 py-2.5 flex gap-2.5">
                <div className="w-12 shrink-0 text-right font-mono tabular-nums pt-0.5">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">{time}</div>
                  <div className="text-[10px] text-slate-400">{date}</div>
                </div>
                <div className="flex flex-col items-center shrink-0 pt-1.5">
                  <span className={`w-2 h-2 rounded-full ${dotClass}`} />
                  <span className="w-px flex-1 mt-1 bg-slate-200 dark:bg-slate-700" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                        {actionMeta.label}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {ev.summary}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {ev.actor_name} · {ev.actor_role}
                    </span>
                  </div>
                  <ActivityDiffViewer row={ev} onNotify={onNotify} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
