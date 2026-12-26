import React from 'react';
import { ArrowDown, ArrowUp, EyeOff, GripVertical } from 'lucide-react';
import {
  DashboardWidgetHeight,
  DashboardWidgetId,
  DashboardWidgetLayoutItem,
  DashboardWidgetMeta,
  DashboardWidgetSpan,
  getSpanLabel,
} from '../../services/dashboardWidgetService';

interface DashboardWidgetFrameProps {
  item: DashboardWidgetLayoutItem;
  meta: DashboardWidgetMeta;
  isEditMode: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isDragOver: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onResizeSpan: (span: DashboardWidgetSpan) => void;
  onResizeHeight: (height: DashboardWidgetHeight) => void;
  onHide: () => void;
  onDragStart: (id: DashboardWidgetId) => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>, id: DashboardWidgetId) => void;
  onDrop: (id: DashboardWidgetId) => void;
  onDragEnd: () => void;
  children: React.ReactNode;
}

function getColSpanClass(span: DashboardWidgetSpan): string {
  switch (span) {
    case 4:
      return 'col-span-12 lg:col-span-4';
    case 6:
      return 'col-span-12 lg:col-span-6';
    case 8:
      return 'col-span-12 lg:col-span-8';
    default:
      return 'col-span-12';
  }
}

export const DashboardWidgetFrame: React.FC<DashboardWidgetFrameProps> = ({
  item,
  meta,
  isEditMode,
  canMoveUp,
  canMoveDown,
  isDragOver,
  onMoveUp,
  onMoveDown,
  onResizeSpan,
  onResizeHeight,
  onHide,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  children,
}) => {
  const colClass = getColSpanClass(item.span);

  const heightClass =
    item.height === 'compact'
      ? 'max-h-[340px] overflow-y-auto'
      : item.height === 'expanded'
      ? 'min-h-[360px]'
      : '';

  if (!isEditMode) {
    return (
      <div className={`${colClass} min-w-0 ${heightClass}`}>
        {children}
      </div>
    );
  }

  return (
    <div
      draggable
      onDragStart={() => onDragStart(item.id)}
      onDragOver={(e) => onDragOver(e, item.id)}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(item.id);
      }}
      onDragEnd={onDragEnd}
      className={`${colClass} min-w-0 rounded-2xl border-2 border-dashed transition-colors p-1.5 space-y-1.5 ${
        isDragOver
          ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
          : 'border-indigo-300/70 dark:border-indigo-700/60 bg-slate-50/40 dark:bg-slate-900/40'
      }`}
    >
      {/* Toolbar Edit Widget — Mobile & Desktop */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span
            className="hidden lg:inline-flex text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
            title="Seret untuk memindahkan posisi"
          >
            <GripVertical className="w-4 h-4" />
          </span>
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
            {meta.title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {/* Geser Urutan (Mobile & Desktop) */}
          <button
            type="button"
            disabled={!canMoveUp}
            onClick={onMoveUp}
            className="h-7 w-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center disabled:opacity-35 cursor-pointer"
            title="Geser ke atas"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canMoveDown}
            onClick={onMoveDown}
            className="h-7 w-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center disabled:opacity-35 cursor-pointer"
            title="Geser ke bawah"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>

          {/* Ubah Lebar (Desktop >= 1024px) */}
          {meta.allowedSpans.length > 1 && (
            <div className="hidden lg:inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-0.5">
              {meta.allowedSpans.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onResizeSpan(sp)}
                  className={`h-6 px-2 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                    item.span === sp
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title={`Lebar ${getSpanLabel(sp)}`}
                >
                  {getSpanLabel(sp)}
                </button>
              ))}
            </div>
          )}

          {/* Ubah Tinggi */}
          <select
            value={item.height}
            onChange={(e) => onResizeHeight(e.target.value as DashboardWidgetHeight)}
            className="h-7 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
            title="Tinggi widget"
          >
            <option value="compact">Ringkas</option>
            <option value="standard">Standar</option>
            <option value="expanded">Luas</option>
          </select>

          {/* Sembunyikan Widget */}
          <button
            type="button"
            onClick={onHide}
            className="h-7 w-7 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center cursor-pointer"
            title="Sembunyikan widget"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className={`${heightClass} opacity-95 pointer-events-none select-none`}>
        {children}
      </div>
    </div>
  );
};
