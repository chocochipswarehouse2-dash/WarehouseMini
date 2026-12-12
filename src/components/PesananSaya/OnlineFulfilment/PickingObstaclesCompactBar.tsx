import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import type { OnlineOrder, OnlineOrderItem, SkuAvailabilityInfo } from '../../../services/onlineFulfilmentService';
import type { ProductItem } from '../../../types';
import { lookupProductBySku } from '../../../utils/productLookup';

export interface PickingObstacleShortAlertItem {
  order: OnlineOrder;
  item: OnlineOrderItem;
  shortQty: number;
}

export interface PickingObstaclesCompactBarProps {
  title?: string;
  activeShortCount: number;
  activeOverCount: number;
  activeWrongCount: number;
  resolvedCount: number;
  /** Optional inline preview list (only rendered when user explicitly clicks "Rincian"). */
  shortAlertsPreview?: PickingObstacleShortAlertItem[];
  stockMap?: Map<string, SkuAvailabilityInfo>;
  productCatalog?: ProductItem[];
  onOpenModal: () => void;
  className?: string;
}

export const PickingObstaclesCompactBar: React.FC<PickingObstaclesCompactBarProps> = ({
  title = 'Hambatan Picking',
  activeShortCount,
  activeOverCount,
  activeWrongCount,
  resolvedCount,
  shortAlertsPreview,
  stockMap,
  productCatalog,
  onOpenModal,
  className = '',
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const hasActive = activeShortCount > 0 || activeOverCount > 0 || activeWrongCount > 0;
  if (!hasActive && resolvedCount <= 0) return null;

  if (!hasActive && resolvedCount > 0) {
    return (
      <div
        className={`px-3 py-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 dark:border-emerald-800/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs ${className}`}
      >
        <div className="flex items-center gap-1.5 font-medium min-w-0">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="truncate">
            {resolvedCount} hambatan picking sudah selesai
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenModal}
          className="py-1 px-2.5 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0 transition-colors cursor-pointer"
        >
          Riwayat
        </button>
      </div>
    );
  }

  const summaryParts: string[] = [];
  if (activeShortCount > 0) summaryParts.push(`${activeShortCount} kurang`);
  if (activeOverCount > 0) summaryParts.push(`${activeOverCount} lebih`);
  if (activeWrongCount > 0) summaryParts.push(`${activeWrongCount} salah SKU`);

  const canPreview = Boolean(shortAlertsPreview && shortAlertsPreview.length > 0);

  return (
    <div
      className={`rounded-xl border border-rose-200/90 bg-rose-50/75 dark:border-rose-900/70 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200 text-xs overflow-hidden ${className}`}
    >
      <div className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
          <span className="font-semibold text-rose-950 dark:text-rose-100">
            {title}:
          </span>
          <span className="font-bold text-rose-700 dark:text-rose-300 tabular-nums">
            {summaryParts.join(' · ')}
          </span>
          {resolvedCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-100/90 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-[10px] font-semibold tabular-nums">
              {resolvedCount} selesai
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canPreview && (
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              aria-expanded={isExpanded}
              className="py-1 px-2 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-white/80 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900 text-rose-700 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>{isExpanded ? 'Tutup' : 'Rincian'}</span>
              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenModal}
            className="py-1 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold transition-colors cursor-pointer"
          >
            Kroscek &amp; Tindak Lanjut
          </button>
        </div>
      </div>

      {isExpanded && canPreview && shortAlertsPreview && (
        <div className="px-3 py-2 border-t border-rose-200/70 dark:border-rose-900/60 bg-white/60 dark:bg-slate-950/30 space-y-1 text-[11px] max-h-36 overflow-y-auto">
          {shortAlertsPreview.slice(0, 8).map((al, i) => {
            const cleanSku = String(al.item.sku || '').trim().toUpperCase();
            const avail = stockMap?.get(cleanSku);
            const master = lookupProductBySku(cleanSku, productCatalog || [], al.item.nama_produk, al.item.size);
            const dispName = master.nama_produk || al.item.nama_produk || cleanSku;
            const dispSize =
              master.size && master.size !== '-'
                ? master.size
                : al.item.size && al.item.size !== '-'
                  ? al.item.size
                  : '';
            return (
              <div
                key={`${al.order.id}-${al.item.sku}-${i}`}
                className="flex flex-wrap items-center justify-between gap-2 py-0.5"
              >
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                  <span className="font-bold font-mono">#{al.order.daily_seq_no || '-'}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">{al.order.order_no}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono font-semibold">{cleanSku}</span>
                  <span className="text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                    {dispName}
                  </span>
                  {dispSize && (
                    <span className="px-1.5 py-0.2 rounded bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                      {dispSize}
                    </span>
                  )}
                  <span className="font-bold text-rose-700 dark:text-rose-300">
                    -{al.shortQty} pcs
                  </span>
                </span>
                <span className="font-semibold text-[10.5px] text-rose-600 dark:text-rose-400 shrink-0">
                  {avail?.storeStocks?.length
                    ? `Store: ${avail.storeStocks.map((s) => `${s.store} [${s.qty}]`).join(' · ')}`
                    : 'Stok Store kosong'}
                </span>
              </div>
            );
          })}
          {shortAlertsPreview.length > 8 && (
            <div className="pt-0.5 text-[10.5px] font-medium text-rose-700 dark:text-rose-300">
              +{shortAlertsPreview.length - 8} item lainnya — buka Kroscek &amp; Tindak Lanjut untuk daftar lengkap.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
