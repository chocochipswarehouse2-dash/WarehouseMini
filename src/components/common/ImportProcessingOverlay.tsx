import React from 'react';
import { FileSpreadsheet, RefreshCw } from 'lucide-react';

export interface ImportProcessingState {
  title?: string;
  stage: string;
  fileName?: string;
  step?: number;
  totalSteps?: number;
  detail?: string;
}

interface ImportProcessingOverlayProps {
  state: ImportProcessingState | null;
}

function getProgressWidthClass(step?: number, totalSteps?: number): string {
  if (!step || !totalSteps || totalSteps <= 0) {
    return 'w-2/3 animate-pulse';
  }
  const ratio = Math.min(1, Math.max(0, step / totalSteps));
  if (ratio >= 0.9) return 'w-[94%]';
  if (ratio >= 0.7) return 'w-[74%]';
  if (ratio >= 0.5) return 'w-[54%]';
  if (ratio >= 0.25) return 'w-[30%]';
  return 'w-[12%]';
}

export const yieldForPaint = () =>
  new Promise<void>((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => window.setTimeout(resolve, 16));
    } else {
      setTimeout(resolve, 24);
    }
  });

export const ImportProcessingOverlay: React.FC<ImportProcessingOverlayProps> = ({ state }) => {
  if (!state) return null;

  const widthClass = getProgressWidthClass(state.step, state.totalSteps);
  const stepLabel =
    state.step && state.totalSteps && state.totalSteps > 1
      ? `Tahap ${Math.min(state.step, state.totalSteps)} dari ${state.totalSteps}`
      : null;

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6">
        <div className="flex items-center gap-3.5">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/60">
            <span className="absolute inset-0 rounded-xl bg-indigo-400/20 animate-ping" />
            <RefreshCw className="relative h-5 w-5 text-indigo-600 dark:text-indigo-400 animate-spin" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
              {state.title || 'Memproses File Impor'}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
              {state.stage}
            </div>
          </div>
        </div>

        {(state.fileName || state.detail) && (
          <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
            <span className="truncate font-mono" title={state.fileName || state.detail}>
              {state.fileName || state.detail}
            </span>
          </div>
        )}

        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300 ease-out ${widthClass}`}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>{stepLabel || 'Mohon tunggu sebentar...'}</span>
            <span>Jangan tutup halaman</span>
          </div>
        </div>
      </div>
    </div>
  );
};
