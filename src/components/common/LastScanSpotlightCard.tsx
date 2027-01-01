import React, { memo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ScanLine,
  Undo2,
  X,
} from 'lucide-react';

export type LastScanSpotlightStatus = 'progress' | 'complete' | 'over' | 'extra';

export interface LastScanSpotlightData {
  seq: number;
  sku: string;
  nama_produk: string;
  size: string;
  qty_sj: number;
  qty_scan: number;
  status: LastScanSpotlightStatus;
  timestamp: string;
}

export interface LastScanSpotlightCardProps {
  scan: LastScanSpotlightData | null;
  hiddenByFilterLabel?: string | null;
  onShowAllFilter?: () => void;
  onUndoLastScan?: (scan: LastScanSpotlightData) => void;
  onDismiss?: () => void;
  compact?: boolean;
}

export const LastScanSpotlightCard = memo<LastScanSpotlightCardProps>(
  ({
    scan,
    hiddenByFilterLabel,
    onShowAllFilter,
    onUndoLastScan,
    onDismiss,
    compact = false,
  }) => {
    if (!scan) return null;

    const cleanSize = String(scan.size || '').trim();
    const showSize =
      cleanSize !== '' &&
      cleanSize !== '-' &&
      cleanSize.toLowerCase() !== 'default';

    const overQty = Math.max(0, scan.qty_scan - scan.qty_sj);
    const progressPct =
      scan.qty_sj > 0
        ? Math.min(100, Math.round((scan.qty_scan / scan.qty_sj) * 100))
        : 100;

    const theme = (() => {
      switch (scan.status) {
        case 'complete':
          return {
            container:
              'border-emerald-200 dark:border-emerald-800 border-l-emerald-500 bg-emerald-50/85 dark:bg-emerald-950/40',
            badge: 'bg-emerald-600 text-white',
            badgeText: 'Pas dengan SJ',
            qtyText: 'text-emerald-700 dark:text-emerald-300',
            barFill: 'bg-emerald-500',
            barTrack: 'bg-emerald-200/70 dark:bg-emerald-900/60',
            metaText: 'text-emerald-800/80 dark:text-emerald-300/80',
            Icon: CheckCircle2,
          };
        case 'over':
          return {
            container:
              'border-amber-200 dark:border-amber-800 border-l-amber-500 bg-amber-50/90 dark:bg-amber-950/40',
            badge: 'bg-amber-500 text-white',
            badgeText: `Lebih +${overQty}`,
            qtyText: 'text-amber-800 dark:text-amber-300',
            barFill: 'bg-amber-500',
            barTrack: 'bg-amber-200/70 dark:bg-amber-900/60',
            metaText: 'text-amber-900/80 dark:text-amber-300/80',
            Icon: AlertTriangle,
          };
        case 'extra':
          return {
            container:
              'border-rose-200 dark:border-rose-800 border-l-rose-500 bg-rose-50/90 dark:bg-rose-950/40',
            badge: 'bg-rose-600 text-white',
            badgeText: 'Di Luar SJ',
            qtyText: 'text-rose-700 dark:text-rose-300',
            barFill: 'bg-rose-500',
            barTrack: 'bg-rose-200/70 dark:bg-rose-900/60',
            metaText: 'text-rose-800/80 dark:text-rose-300/80',
            Icon: AlertTriangle,
          };
        case 'progress':
        default:
          return {
            container:
              'border-indigo-200 dark:border-indigo-800 border-l-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/35',
            badge: 'bg-indigo-600 text-white',
            badgeText: '+1 Masuk',
            qtyText: 'text-indigo-700 dark:text-indigo-300',
            barFill: 'bg-indigo-600 dark:bg-indigo-400',
            barTrack: 'bg-indigo-200/70 dark:bg-indigo-900/60',
            metaText: 'text-indigo-800/80 dark:text-indigo-300/80',
            Icon: ScanLine,
          };
      }
    })();

    const StatusIcon = theme.Icon;

    return (
      <div
        key={scan.seq}
        role="status"
        aria-live="polite"
        className={`wms-scan-flash rounded-xl border border-l-4 transition-colors ${theme.container} ${
          compact ? 'px-2.5 py-2 space-y-1.5' : 'px-3 py-2.5 space-y-2'
        }`}
      >
        <div className="flex items-start sm:items-center justify-between gap-2.5">
          {/* Left: Status + Product Name + Size + SKU */}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold tracking-tight ${theme.badge}`}
              >
                <StatusIcon className="w-3 h-3 shrink-0" />
                <span>{theme.badgeText}</span>
              </span>
              <span className={`font-mono text-[10px] font-bold tabular-nums ${theme.metaText}`}>
                Scan #{scan.seq}
              </span>
              {scan.timestamp && (
                <span className={`font-mono text-[10px] tabular-nums ${theme.metaText}`}>
                  {scan.timestamp}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap leading-snug pt-0.5">
              <span className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white break-words">
                {scan.nama_produk}
              </span>
              {showSize && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] font-extrabold bg-white/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 shrink-0">
                  {cleanSize}
                </span>
              )}
            </div>

            <div className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate" title={scan.sku}>
              {scan.sku}
            </div>
          </div>

          {/* Right: Progress Metric + Undo -1 + Dismiss */}
          <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
            <div className="text-right tabular-nums">
              {scan.status === 'extra' ? (
                <>
                  <span className="block text-[9.5px] font-bold uppercase tracking-wide text-rose-700/80 dark:text-rose-300/80">
                    Fisik
                  </span>
                  <span className={`font-mono text-base sm:text-lg font-black leading-none ${theme.qtyText}`}>
                    {scan.qty_scan}
                  </span>
                </>
              ) : (
                <>
                  <div className="flex items-baseline justify-end gap-0.5 leading-none">
                    <span className={`font-mono text-base sm:text-lg font-black ${theme.qtyText}`}>
                      {scan.qty_scan}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      /{scan.qty_sj}
                    </span>
                  </div>
                  <div className={`w-16 sm:w-20 h-1.5 rounded-full overflow-hidden mt-1 ml-auto ${theme.barTrack}`}>
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${theme.barFill}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </>
              )}
            </div>

            {onUndoLastScan && (
              <button
                type="button"
                onClick={() => onUndoLastScan(scan)}
                disabled={scan.qty_scan <= 0}
                title="Kurangi 1 dari scan barusan"
                aria-label="Kurangi 1 dari scan barusan"
                className="h-8 px-2 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-2xs"
              >
                <Undo2 className="w-3 h-3 shrink-0" />
                <span>-1</span>
              </button>
            )}

            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                title="Tutup kartu scan terakhir"
                aria-label="Tutup kartu scan terakhir"
                className="w-7 h-7 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {hiddenByFilterLabel && (
          <div className="pt-1.5 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-700 dark:text-slate-200 font-medium">
              Produk ini tersembunyi oleh {hiddenByFilterLabel}.
            </span>
            {onShowAllFilter && (
              <button
                type="button"
                onClick={onShowAllFilter}
                className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer whitespace-nowrap"
              >
                Tampilkan Semua
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

LastScanSpotlightCard.displayName = 'LastScanSpotlightCard';
