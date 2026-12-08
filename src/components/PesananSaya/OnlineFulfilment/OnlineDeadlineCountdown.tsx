import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import type { OnlineOrder } from '../../../services/onlineFulfilmentService';

export function parseOnlineDeadlineMs(deadlineStr: string): number | null {
  const s = String(deadlineStr || '').trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) {
    const d = new Date(
      Number(iso[1]),
      Number(iso[2]) - 1,
      Number(iso[3]),
      Number(iso[4] || 23),
      Number(iso[5] || 59),
      Number(iso[6] || 0)
    );
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (dmy) {
    const d = new Date(
      Number(dmy[3]),
      Number(dmy[2]) - 1,
      Number(dmy[1]),
      Number(dmy[4] || 23),
      Number(dmy[5] || 59),
      0
    );
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? null : parsed;
}

export function formatDurationRealtime(absMs: number): string {
  const totalSec = Math.max(0, Math.floor(absMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}h ${hours}j ${mins}m`;
  if (hours < 6) return `${hours}j ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}d`;
  return `${hours}j ${mins}m`;
}

export function getDeadlineCountdown(
  deadlineStr: string,
  serviceTier: OnlineOrder['service_tier'],
  nowMs: number
): { label: string; cls: string; exactText: string } {
  const ms = parseOnlineDeadlineMs(deadlineStr);
  if (ms === null) {
    return {
      label: deadlineStr || '-',
      cls: 'text-slate-500 dark:text-slate-400',
      exactText: deadlineStr || '-',
    };
  }
  const d = new Date(ms);
  const exactText = d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const diffMs = ms - nowMs;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMs <= 0) {
    return {
      label: `Lewat ${formatDurationRealtime(diffMs)}`,
      cls: 'bg-rose-600 text-white border-rose-600',
      exactText,
    };
  }
  const urgentThreshold = serviceTier === 'instan' || serviceTier === 'sameday' ? 120 : 240;
  if (diffMin <= urgentThreshold) {
    return {
      label: `Sisa ${formatDurationRealtime(diffMs)}`,
      cls: 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      exactText,
    };
  }
  if (diffMin <= 360) {
    return {
      label: `Sisa ${formatDurationRealtime(diffMs)}`,
      cls: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
      exactText,
    };
  }
  return {
    label: `Sisa ${formatDurationRealtime(diffMs)}`,
    cls: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    exactText,
  };
}

// Single shared module-level clocks so mounted 5,000-line tabs NEVER re-render on a timer.
const secondSubscribers = new Set<(now: number) => void>();
const minuteSubscribers = new Set<(now: number) => void>();
let secondTimerId: ReturnType<typeof setInterval> | null = null;
let minuteTimerId: ReturnType<typeof setInterval> | null = null;
let visibilityBound = false;

function stopClockTimers(): void {
  if (secondTimerId !== null) {
    clearInterval(secondTimerId);
    secondTimerId = null;
  }
  if (minuteTimerId !== null) {
    clearInterval(minuteTimerId);
    minuteTimerId = null;
  }
}

function syncClockTimers(): void {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    stopClockTimers();
    return;
  }
  if (secondSubscribers.size > 0 && secondTimerId === null) {
    secondTimerId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = Date.now();
      secondSubscribers.forEach((cb) => cb(now));
    }, 1000);
  } else if (secondSubscribers.size === 0 && secondTimerId !== null) {
    clearInterval(secondTimerId);
    secondTimerId = null;
  }

  if (minuteSubscribers.size > 0 && minuteTimerId === null) {
    minuteTimerId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = Date.now();
      minuteSubscribers.forEach((cb) => cb(now));
    }, 30000);
  } else if (minuteSubscribers.size === 0 && minuteTimerId !== null) {
    clearInterval(minuteTimerId);
    minuteTimerId = null;
  }
}

function ensureVisibilityListener(): void {
  if (visibilityBound || typeof document === 'undefined') return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const now = Date.now();
      secondSubscribers.forEach((cb) => cb(now));
      minuteSubscribers.forEach((cb) => cb(now));
      syncClockTimers();
    } else {
      stopClockTimers();
    }
  });
}

/**
 * Subscribe to a single shared second (or 30s) clock while `enabled` is true.
 */
export function useSharedSecondClock(enabled: boolean, coarseOnly = false): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    ensureVisibilityListener();
    setNowMs(Date.now());
    const bucket = coarseOnly ? minuteSubscribers : secondSubscribers;
    bucket.add(setNowMs);
    syncClockTimers();
    return () => {
      bucket.delete(setNowMs);
      syncClockTimers();
    };
  }, [enabled, coarseOnly]);

  return nowMs;
}

interface OnlineDeadlineCountdownProps {
  deadlineStr: string;
  serviceTier: OnlineOrder['service_tier'];
  variant: 'table' | 'compact' | 'card';
  isActive?: boolean;
}

/**
 * Isolated memoized deadline countdown pill so parent marketplace tabs never re-render every second.
 */
export const OnlineDeadlineCountdown: React.FC<OnlineDeadlineCountdownProps> = React.memo(
  ({ deadlineStr, serviceTier, variant, isActive = true }) => {
    const targetMs = parseOnlineDeadlineMs(deadlineStr);
    const needsSecondPrecision =
      isActive &&
      targetMs !== null &&
      targetMs > Date.now() &&
      targetMs - Date.now() < 6 * 3600 * 1000;
    const shouldTick = isActive && targetMs !== null && targetMs > Date.now();

    const nowMs = useSharedSecondClock(shouldTick, !needsSecondPrecision);
    const countdown = getDeadlineCountdown(deadlineStr, serviceTier, nowMs);

    if (variant === 'table') {
      return (
        <div className="space-y-1">
          <div className="text-[10px] font-mono text-slate-700 dark:text-slate-200 font-semibold">
            {countdown.exactText}
          </div>
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-bold border tabular-nums ${countdown.cls}`}
          >
            <Clock className="w-2.5 h-2.5 shrink-0" />
            {countdown.label}
          </span>
        </div>
      );
    }

    if (variant === 'compact') {
      return (
        <span
          className={`px-1.5 py-0.2 rounded font-mono font-bold border tabular-nums ${countdown.cls}`}
        >
          {countdown.label}
        </span>
      );
    }

    return (
      <div
        className={`inline-block mt-0.5 px-1.5 py-0.2 rounded font-mono text-[10px] font-bold border tabular-nums ${countdown.cls}`}
      >
        {countdown.label}
      </div>
    );
  }
);
