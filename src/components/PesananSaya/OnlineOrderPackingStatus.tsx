import React from 'react';
import { PackageCheck } from 'lucide-react';
import type { OnlineOrder } from '../../services/onlineFulfilmentService';
import type { ManualAlterPackingInfo } from '../../services/universalFulfilmentScanService';

interface OnlineOrderPackingStatusProps {
  order: OnlineOrder;
  packInfo: ManualAlterPackingInfo | null;
  pickSummaryLabel?: string | null;
  compact?: boolean;
}

export const OnlineOrderPackingStatus: React.FC<OnlineOrderPackingStatusProps> = ({
  order,
  packInfo,
  pickSummaryLabel,
  compact = false,
}) => {
  const isCancelled = order.wms_status === 'cancelled' || order.wms_status === 'returned';
  const isPackedStatus =
    Boolean(packInfo) ||
    order.wms_status === 'packed' ||
    order.wms_status === 'ready_pickup' ||
    order.wms_status === 'handed_over';
  const isPicked =
    isPackedStatus ||
    Boolean(pickSummaryLabel && /lengkap|picked|selesai/i.test(pickSummaryLabel));
  const hasLabel =
    Boolean((order as any).label_printed_at) ||
    Boolean((order as any).label_printed) ||
    Boolean(order.batch_id) ||
    Boolean(order.tracking_no);

  if (isCancelled) return null;

  const packTime = packInfo?.completed_at
    ? (() => {
        const d = new Date(packInfo.completed_at);
        return isNaN(d.getTime())
          ? ''
          : d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      })()
    : '';

  return (
    <div className={compact ? 'flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]' : 'space-y-1'}>
      {isPackedStatus && (
        <div
          className="text-[10px] text-amber-700 dark:text-amber-300 space-y-0.5 min-w-0"
          title={`Sudah Packing${packInfo?.packing_no ? ` (${packInfo.packing_no})` : ''}${packInfo?.operator_name ? ` oleh ${packInfo.operator_name}` : ''}`}
        >
          <div className="flex items-center gap-1 font-semibold">
            <PackageCheck className="w-3 h-3 shrink-0" />
            <span>
              Sudah Packing{packTime ? ` · ${packTime}` : ''}
            </span>
          </div>
          {packInfo?.packing_no && !compact && (
            <div className="font-mono text-[9.5px] opacity-85 truncate tabular-nums">
              {packInfo.packing_no}
            </div>
          )}
        </div>
      )}

      {(isPicked || hasLabel || isPackedStatus) && (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[9.5px] font-bold leading-tight">
          <span className={isPicked ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
            Pick {isPicked ? '✓' : '·'}
          </span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span className={hasLabel ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
            Label {hasLabel ? '✓' : '·'}
          </span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span className={isPackedStatus ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
            Pack {isPackedStatus ? '✓' : '·'}
          </span>
        </div>
      )}
    </div>
  );
};
