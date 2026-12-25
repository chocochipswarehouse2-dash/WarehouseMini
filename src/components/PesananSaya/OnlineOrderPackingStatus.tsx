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
  const hasPackRecord = Boolean(packInfo);
  const isPostPackingStatus =
    order.wms_status === 'packed' ||
    order.wms_status === 'ready_pickup' ||
    order.wms_status === 'handed_over';
  const isPicked =
    hasPackRecord ||
    isPostPackingStatus ||
    Boolean(pickSummaryLabel && /lengkap|picked|selesai/i.test(pickSummaryLabel));
  const hasLabel =
    Boolean((order as any).label_printed_at) ||
    Boolean((order as any).label_printed) ||
    Boolean(order.batch_id) ||
    Boolean(order.tracking_no);

  if (isCancelled) return null;

  const parsedPackDate = packInfo?.completed_at ? new Date(packInfo.completed_at) : null;
  const hasValidPackDate = Boolean(parsedPackDate && !isNaN(parsedPackDate.getTime()));
  const packTime = hasValidPackDate
    ? parsedPackDate!.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    : '';
  const packFullDateTime = hasValidPackDate
    ? parsedPackDate!.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const packTooltip = packInfo
    ? `Sudah Packing${packInfo.packing_no ? ` (${packInfo.packing_no})` : ''}${packFullDateTime ? ` · ${packFullDateTime}` : ''}${packInfo.operator_name ? ` oleh ${packInfo.operator_name}` : ''}${packInfo.source_type === 'manual_packing' ? ' [Scan Manual]' : ''}`
    : isPostPackingStatus
      ? order.tracking_no
        ? 'Belum ada catatan waktu Scan Packing CCTV yang cocok dengan Order ID / No. Resi ini'
        : 'Belum ada catatan waktu Scan Packing CCTV terhubung (input No. Resi bila di-scan lewat Scan Manual)'
      : '';

  return (
    <div className={compact ? 'flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]' : 'space-y-1'}>
      {hasPackRecord && (
        <div
          className="text-[10px] text-amber-700 dark:text-amber-300 space-y-0.5 min-w-0"
          title={packTooltip}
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

      {(isPicked || hasLabel || hasPackRecord || isPostPackingStatus) && (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[9.5px] font-bold leading-tight">
          <span className={isPicked ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
            Pick {isPicked ? '✓' : '·'}
          </span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span className={hasLabel ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
            Label {hasLabel ? '✓' : '·'}
          </span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span
            className={hasPackRecord ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}
            title={packTooltip || undefined}
          >
            Pack {hasPackRecord ? '✓' : isPostPackingStatus ? '—' : '·'}
          </span>
        </div>
      )}
    </div>
  );
};
