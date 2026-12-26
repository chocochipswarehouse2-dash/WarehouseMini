import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Calendar,
  Check,
  Layers,
  Plus,
  RotateCcw,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  DashboardWidgetCategory,
  DashboardWidgetId,
  DashboardWidgetLayoutItem,
  DashboardWidgetMeta,
  getSpanLabel,
} from '../../services/dashboardWidgetService';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';

interface DashboardWidgetGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  allowedWidgets: DashboardWidgetMeta[];
  layout: DashboardWidgetLayoutItem[];
  onToggleWidget: (id: DashboardWidgetId) => void;
  onResetDefault: () => void;
}

export const DashboardWidgetGalleryModal: React.FC<DashboardWidgetGalleryModalProps> = ({
  isOpen,
  onClose,
  allowedWidgets,
  layout,
  onToggleWidget,
  onResetDefault,
}) => {
  const [catFilter, setCatFilter] = useState<'all' | DashboardWidgetCategory>('all');

  const layoutMap = useMemo(
    () => (isOpen ? new Map(layout.map((l) => [l.id, l])) : new Map<DashboardWidgetId, DashboardWidgetLayoutItem>()),
    [isOpen, layout]
  );

  const filteredWidgets = useMemo(() => {
    if (!isOpen) return [];
    if (catFilter === 'all') return allowedWidgets;
    return allowedWidgets.filter((w) => w.category === catFilter);
  }, [isOpen, allowedWidgets, catFilter]);

  if (!isOpen) return null;

  const visibleCount = layout.filter((l) => l.visible).length;

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4">
      <div className="flex flex-col w-full max-h-[88vh] sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Galeri Widget Dashboard
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {visibleCount} dari {allowedWidgets.length} widget aktif · widget tersembunyi tidak menarik data.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="shrink-0 px-4 pt-3 pb-1">
          <MobileExpandingTabs
            ariaLabel="Kategori Widget"
            variant="pill"
            activeId={catFilter}
            onChange={(id) => setCatFilter(id as 'all' | DashboardWidgetCategory)}
            items={[
              { id: 'all', label: 'Semua', shortLabel: 'Semua', icon: Layers },
              { id: 'pesanan', label: 'Pesanan', shortLabel: 'Pesanan', icon: ShoppingBag },
              { id: 'gudang', label: 'Gudang', shortLabel: 'Gudang', icon: Boxes },
              { id: 'analisa', label: 'Analisa', shortLabel: 'Analisa', icon: BarChart3 },
              { id: 'agenda_alat', label: 'Agenda & Alat', shortLabel: 'Alat', icon: Calendar },
            ]}
          />
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filteredWidgets.map((meta) => {
            const state = layoutMap.get(meta.id);
            const isActive = Boolean(state?.visible);
            return (
              <div
                key={meta.id}
                className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
                  isActive
                    ? 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-indigo-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="min-w-[200px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {meta.title}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                      Lebar {getSpanLabel(state?.span || meta.defaultSpan)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {meta.shortDesc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleWidget(meta.id)}
                  className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800 hover:bg-indigo-100'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {isActive ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  {isActive ? 'Terpasang' : 'Pasang'}
                </button>
              </div>
            );
          })}
        </div>

        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            onClick={onResetDefault}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Bawaan
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
