import React, { useRef, useState } from 'react';
import { ArrowUpDown, Check } from 'lucide-react';
import { ResponsiveMenuPopover } from '../../common/ResponsiveMenuPopover';
import type { OnlineOrderSortOption } from '../../../services/onlineFulfilmentService';

export interface OnlineSortPopoverButtonProps {
  value: OnlineOrderSortOption;
  onChange: (next: OnlineOrderSortOption) => void;
}

const SORT_OPTIONS: Array<{
  value: OnlineOrderSortOption;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  {
    value: 'seq_desc',
    label: 'No. Urut Terbaru (#Akhir → #1)',
    shortLabel: '#Terbaru',
    desc: 'Nomor proses terakhir di paling atas',
  },
  {
    value: 'seq_asc',
    label: 'No. Urut Terlama (#1 → #Akhir)',
    shortLabel: '#Terlama',
    desc: 'Nomor proses awal (#1) di paling atas',
  },
  {
    value: 'updated_desc',
    label: 'Update Terbaru',
    shortLabel: 'Update Terbaru',
    desc: 'Waktu perubahan status paling baru',
  },
  {
    value: 'deadline_asc',
    label: 'Batas Kirim Terdekat',
    shortLabel: 'Batas Kirim',
    desc: 'Tenggat pengiriman paling mendesak',
  },
  {
    value: 'order_created_desc',
    label: 'Waktu Order Terbaru',
    shortLabel: 'Order Terbaru',
    desc: 'Pesanan masuk paling baru di atas',
  },
  {
    value: 'default',
    label: 'Bawaan Tab',
    shortLabel: 'Urutkan',
    desc: 'Prioritas ekspedisi / urutan standar tab',
  },
];

export const OnlineSortPopoverButton: React.FC<OnlineSortPopoverButtonProps> = ({
  value,
  onChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeMeta = SORT_OPTIONS.find((o) => o.value === value) || SORT_OPTIONS[SORT_OPTIONS.length - 1];
  const isCustom = value !== 'default';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className={`py-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-semibold border flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
          isCustom || isOpen
            ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
        }`}
        title={`Urutkan daftar: ${activeMeta.label}`}
      >
        <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{isCustom ? activeMeta.shortLabel : 'Urutkan'}</span>
        {isCustom && (
          <span className="sm:hidden w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
        )}
      </button>

      <ResponsiveMenuPopover
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        triggerRef={triggerRef}
        title="Urutkan Pesanan"
        subtitle="Pilih urutan daftar pesanan"
        desktopWidth={268}
        desktopAlign="right"
      >
        <div className="py-1 space-y-0.5">
          {SORT_OPTIONS.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg text-left flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className={`text-xs leading-snug ${selected ? 'font-bold' : 'font-semibold'}`}>
                    {opt.label}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    {opt.desc}
                  </div>
                </div>
                {selected && <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />}
              </button>
            );
          })}
        </div>
      </ResponsiveMenuPopover>
    </>
  );
};
