import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ExternalLink, Filter, LayoutGrid, Lock, MapPin, Package, Table2, Unlock, Wrench, Boxes, ShoppingCart, X } from 'lucide-react';
import {
  type InventoryAreaRow,
  type InventoryQtyFilters,
  type InventorySkuGroup,
  type InventorySortOption,
  type QtyColumnFilter,
  type QtyFilterOperator,
  groupRowsBySku,
  isQtyFilterActive,
} from './inventoryModel';
import { isCorruptedColorCodeSize } from '../../utils/sortUtils';
import { getPickingPriority, getRegisteredAreaRule } from '../../services/supabase';
import type { RackZoneColor } from '../../services/rackCapacityService';
import {
  buildSkuLocReservationKey,
  type BinReservationSummary,
} from '../../services/stockReservationService';

const DYNAMIC_AREA_BADGE_COLORS: Record<RackZoneColor, string> = {
  blue: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  purple: 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  rose: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  amber: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  emerald: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  cyan: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  slate: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
};

const COMPARISON_BLOCK_STYLES: Record<
  RackZoneColor,
  {
    rowBg: string;
    dpCellDesktop: string;
    dpCellMobile: string;
    mobileRowBorder: string;
    cardBox: string;
    cardTitle: string;
    cardIcon: string;
    cardDpBadge: string;
    cardRowBorder: string;
    locBtn: string;
    locQty: string;
  }
> = {
  blue: {
    rowBg: '',
    dpCellDesktop: 'text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-950/20',
    dpCellMobile: 'text-blue-600 dark:text-blue-400 bg-blue-50/35 dark:bg-blue-950/20 border-r border-slate-200/80 dark:border-slate-800',
    mobileRowBorder: 'border-slate-100 dark:border-slate-800/80',
    cardBox: 'border-blue-200/60 dark:border-blue-900/40 bg-blue-50/20 dark:bg-blue-950/10',
    cardTitle: 'text-blue-800 dark:text-blue-300',
    cardIcon: 'text-blue-600 dark:text-blue-400',
    cardDpBadge: 'bg-blue-100/80 dark:bg-blue-900/50 text-blue-900 dark:text-blue-200',
    cardRowBorder: 'border-blue-100 dark:border-blue-950/60',
    locBtn: 'bg-white hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-amber-950/60 text-slate-800 hover:text-amber-800 dark:text-slate-200 dark:hover:text-amber-300 border-slate-200 hover:border-amber-400 dark:border-slate-700',
    locQty: 'text-amber-600 dark:text-amber-400',
  },
  rose: {
    rowBg: 'bg-rose-50/25 dark:bg-rose-950/15',
    dpCellDesktop: 'text-rose-600 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/30',
    dpCellMobile: 'text-rose-600 dark:text-rose-400 bg-rose-50/60 dark:bg-rose-950/30 border-r border-rose-200/60 dark:border-rose-900/40',
    mobileRowBorder: 'border-rose-100 dark:border-rose-950/40 bg-rose-50/35 dark:bg-rose-950/15',
    cardBox: 'border-rose-200/60 dark:border-rose-900/40 bg-rose-50/20 dark:bg-rose-950/10',
    cardTitle: 'text-rose-800 dark:text-rose-300',
    cardIcon: 'text-rose-600 dark:text-rose-400',
    cardDpBadge: 'bg-rose-100/80 dark:bg-rose-900/50 text-rose-900 dark:text-rose-200',
    cardRowBorder: 'border-rose-100 dark:border-rose-950/60',
    locBtn: 'bg-white hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-rose-800 hover:text-rose-900 dark:text-rose-200 dark:hover:text-rose-300 border-rose-200 hover:border-rose-400 dark:border-rose-800',
    locQty: 'text-rose-600 dark:text-rose-400',
  },
  emerald: {
    rowBg: 'bg-emerald-50/20 dark:bg-emerald-950/10',
    dpCellDesktop: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/25',
    dpCellMobile: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/25 border-r border-emerald-200/60 dark:border-emerald-900/40',
    mobileRowBorder: 'border-emerald-100 dark:border-emerald-950/40 bg-emerald-50/20 dark:bg-emerald-950/10',
    cardBox: 'border-emerald-200/60 dark:border-emerald-900/40 bg-emerald-50/20 dark:bg-emerald-950/10',
    cardTitle: 'text-emerald-800 dark:text-emerald-300',
    cardIcon: 'text-emerald-600 dark:text-emerald-400',
    cardDpBadge: 'bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-200',
    cardRowBorder: 'border-emerald-100 dark:border-emerald-950/60',
    locBtn: 'bg-white hover:bg-emerald-100 dark:bg-slate-800 dark:hover:bg-emerald-950/60 text-slate-800 dark:text-slate-200 border-emerald-200 hover:border-emerald-400 dark:border-emerald-800',
    locQty: 'text-emerald-600 dark:text-emerald-400',
  },
  amber: {
    rowBg: 'bg-amber-50/20 dark:bg-amber-950/10',
    dpCellDesktop: 'text-amber-700 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/25',
    dpCellMobile: 'text-amber-700 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/25 border-r border-amber-200/60 dark:border-amber-900/40',
    mobileRowBorder: 'border-amber-100 dark:border-amber-950/40 bg-amber-50/20 dark:bg-amber-950/10',
    cardBox: 'border-amber-200/60 dark:border-amber-900/40 bg-amber-50/20 dark:bg-amber-950/10',
    cardTitle: 'text-amber-800 dark:text-amber-300',
    cardIcon: 'text-amber-600 dark:text-amber-400',
    cardDpBadge: 'bg-amber-100/80 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200',
    cardRowBorder: 'border-amber-100 dark:border-amber-950/60',
    locBtn: 'bg-white hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-amber-950/60 text-slate-800 dark:text-slate-200 border-amber-200 hover:border-amber-400 dark:border-amber-800',
    locQty: 'text-amber-600 dark:text-amber-400',
  },
  purple: {
    rowBg: 'bg-purple-50/20 dark:bg-purple-950/10',
    dpCellDesktop: 'text-purple-700 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-950/25',
    dpCellMobile: 'text-purple-700 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-950/25 border-r border-purple-200/60 dark:border-purple-900/40',
    mobileRowBorder: 'border-purple-100 dark:border-purple-950/40 bg-purple-50/20 dark:bg-purple-950/10',
    cardBox: 'border-purple-200/60 dark:border-purple-900/40 bg-purple-50/20 dark:bg-purple-950/10',
    cardTitle: 'text-purple-800 dark:text-purple-300',
    cardIcon: 'text-purple-600 dark:text-purple-400',
    cardDpBadge: 'bg-purple-100/80 dark:bg-purple-900/50 text-purple-900 dark:text-purple-200',
    cardRowBorder: 'border-purple-100 dark:border-purple-950/60',
    locBtn: 'bg-white hover:bg-purple-100 dark:bg-slate-800 dark:hover:bg-purple-950/60 text-slate-800 dark:text-slate-200 border-purple-200 hover:border-purple-400 dark:border-purple-800',
    locQty: 'text-purple-600 dark:text-purple-400',
  },
  cyan: {
    rowBg: 'bg-sky-50/20 dark:bg-sky-950/10',
    dpCellDesktop: 'text-sky-700 dark:text-sky-400 bg-sky-50/50 dark:bg-sky-950/25',
    dpCellMobile: 'text-sky-700 dark:text-sky-400 bg-sky-50/50 dark:bg-sky-950/25 border-r border-sky-200/60 dark:border-sky-900/40',
    mobileRowBorder: 'border-sky-100 dark:border-sky-950/40 bg-sky-50/20 dark:bg-sky-950/10',
    cardBox: 'border-sky-200/60 dark:border-sky-900/40 bg-sky-50/20 dark:bg-sky-950/10',
    cardTitle: 'text-sky-800 dark:text-sky-300',
    cardIcon: 'text-sky-600 dark:text-sky-400',
    cardDpBadge: 'bg-sky-100/80 dark:bg-sky-900/50 text-sky-900 dark:text-sky-200',
    cardRowBorder: 'border-sky-100 dark:border-sky-950/60',
    locBtn: 'bg-white hover:bg-sky-100 dark:bg-slate-800 dark:hover:bg-sky-950/60 text-slate-800 dark:text-slate-200 border-sky-200 hover:border-sky-400 dark:border-sky-800',
    locQty: 'text-sky-600 dark:text-sky-400',
  },
  slate: {
    rowBg: 'bg-slate-50/40 dark:bg-slate-900/20',
    dpCellDesktop: 'text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40',
    dpCellMobile: 'text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40 border-r border-slate-200/80 dark:border-slate-800',
    mobileRowBorder: 'border-slate-100 dark:border-slate-800/80',
    cardBox: 'border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30',
    cardTitle: 'text-slate-700 dark:text-slate-300',
    cardIcon: 'text-slate-500 dark:text-slate-400',
    cardDpBadge: 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
    cardRowBorder: 'border-slate-200/70 dark:border-slate-800',
    locBtn: 'bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700',
    locQty: 'text-amber-600 dark:text-amber-400',
  },
};

// ----------------------------------------------------------------
// Helper: Area Color Badges (Built-in + Dynamic Custom Areas)
// ----------------------------------------------------------------
export const AreaBadge: React.FC<{ area: string; compact?: boolean }> = ({ area, compact = false }) => {
  const a = (area || '').trim();
  let color = DYNAMIC_AREA_BADGE_COLORS.slate;

  if (a === 'Warehouse') {
    color = DYNAMIC_AREA_BADGE_COLORS.blue;
  } else if (a === 'Blok F') {
    color = DYNAMIC_AREA_BADGE_COLORS.purple;
  } else if (a === 'Perbaikan') {
    color = DYNAMIC_AREA_BADGE_COLORS.rose;
  } else if (a === 'Koli' || a === 'Kolian') {
    color = DYNAMIC_AREA_BADGE_COLORS.amber;
  } else if (a === 'Aksesoris') {
    color = 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
  } else if (a === 'Transit') {
    color = DYNAMIC_AREA_BADGE_COLORS.emerald;
  } else if (a === 'OnProgress') {
    color = DYNAMIC_AREA_BADGE_COLORS.cyan;
  } else if (a === 'Sortir') {
    color = 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800';
  } else {
    const dynRule = getRegisteredAreaRule(a);
    if (dynRule?.color && DYNAMIC_AREA_BADGE_COLORS[dynRule.color as RackZoneColor]) {
      color = DYNAMIC_AREA_BADGE_COLORS[dynRule.color as RackZoneColor];
    }
  }

  return (
    <span
      className={`inline-flex items-center justify-center max-w-full whitespace-normal break-words text-center rounded border font-bold tracking-wide uppercase leading-tight ${
        compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 rounded-md text-[10.5px]'
      } ${color}`}
    >
      {a}
    </span>
  );
};

// ----------------------------------------------------------------
// SelisihCell for Detail Drawer
// ----------------------------------------------------------------
const Dot = () => <span className="text-slate-300 dark:text-slate-600 text-[10px]">·</span>;

export const SelisihCell: React.FC<{ v: number; hasData: boolean }> = ({ v, hasData }) => {
  if (v === 0) {
    return hasData ? (
      <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400" title="Fisik = DealPOS">
        =
      </span>
    ) : (
      <Dot />
    );
  }
  return v > 0 ? (
    <span
      className="font-mono text-xs font-black text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-1 rounded border border-amber-200/80 dark:border-amber-900/60"
      title="Fisik lebih banyak dari DealPOS"
    >
      +{v}
    </span>
  ) : (
    <span
      className="font-mono text-xs font-black text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-1 rounded border border-rose-200/80 dark:border-rose-900/60"
      title="Fisik kurang dari DealPOS"
    >
      {v}
    </span>
  );
};

// ----------------------------------------------------------------
// Number / Qty Cell
// ----------------------------------------------------------------
const QtyCell: React.FC<{ v: number; isBold?: boolean }> = ({ v, isBold = false }) => {
  if (v > 0) {
    return (
      <span className={`font-mono ${isBold ? 'text-xs font-black text-amber-600 dark:text-amber-400' : 'text-xs font-extrabold text-slate-900 dark:text-slate-100'}`}>
        {v.toLocaleString('id-ID')}
      </span>
    );
  }
  if (v < 0) {
    return (
      <span className="font-mono text-xs font-black text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-1 rounded border border-rose-200/80 dark:border-rose-900/60">
        {v}
      </span>
    );
  }
  return <span className="text-slate-300 dark:text-slate-600 text-xs font-mono">0</span>;
};

// ----------------------------------------------------------------
// Table Sort Header
// ----------------------------------------------------------------
const SortHead: React.FC<{
  label: string;
  asc: InventorySortOption;
  desc: InventorySortOption;
  sort: InventorySortOption;
  onSort: (s: InventorySortOption) => void;
  className?: string;
  compact?: boolean;
}> = ({ label, asc, desc, sort, onSort, className = '', compact = false }) => {
  const isActive = sort === asc || sort === desc;
  return (
    <button
      type="button"
      onClick={() => onSort(sort === desc ? asc : desc)}
      className={`flex items-center ${compact ? 'gap-0.5' : 'gap-1'} font-extrabold uppercase hover:text-indigo-600 dark:hover:text-amber-400 cursor-pointer transition-colors min-w-0 whitespace-normal leading-tight text-left ${
        isActive ? 'text-indigo-700 dark:text-amber-400' : ''
      } ${className}`}
    >
      <span>{label}</span>
      {sort === asc ? (
        <ArrowUp className="w-3 h-3 text-indigo-600 dark:text-amber-400 shrink-0" />
      ) : sort === desc ? (
        <ArrowDown className="w-3 h-3 text-indigo-600 dark:text-amber-400 shrink-0" />
      ) : (
        <ArrowUpDown className="w-3 h-3 opacity-35 shrink-0" />
      )}
    </button>
  );
};

// ----------------------------------------------------------------
// Excel-Style Column Qty Filter Popover
// ----------------------------------------------------------------
const QtyColumnFilterButton: React.FC<{
  label: string;
  filter?: QtyColumnFilter;
  onChange?: (next?: QtyColumnFilter) => void;
  align?: 'left' | 'right';
}> = ({ label, filter, onChange, align = 'right' }) => {
  const [open, setOpen] = useState(false);
  const [op, setOp] = useState<QtyFilterOperator>(filter?.op || 'GT');
  const [valStr, setValStr] = useState<string>(filter?.val !== undefined ? String(filter.val) : '0');
  const [maxStr, setMaxStr] = useState<string>(filter?.max !== undefined ? String(filter.max) : '');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const active = isQtyFilterActive(filter);

  useEffect(() => {
    if (!open) return;
    setOp(filter?.op && filter.op !== 'ALL' ? filter.op : 'GT');
    setValStr(filter?.val !== undefined ? String(filter.val) : '0');
    setMaxStr(filter?.max !== undefined ? String(filter.max) : '');
  }, [open, filter]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  if (!onChange) return null;

  const applyFilter = (next?: QtyColumnFilter) => {
    onChange(next);
    setOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedVal = valStr.trim() === '' ? undefined : Number(valStr);
    const parsedMax = maxStr.trim() === '' ? undefined : Number(maxStr);
    if (op === 'ALL') {
      applyFilter(undefined);
      return;
    }
    if (op === 'BETWEEN') {
      if (
        (parsedVal === undefined || !Number.isFinite(parsedVal)) &&
        (parsedMax === undefined || !Number.isFinite(parsedMax))
      ) {
        applyFilter(undefined);
        return;
      }
      applyFilter({
        op,
        val: parsedVal !== undefined && Number.isFinite(parsedVal) ? parsedVal : undefined,
        max: parsedMax !== undefined && Number.isFinite(parsedMax) ? parsedMax : undefined,
      });
      return;
    }
    if (parsedVal === undefined || !Number.isFinite(parsedVal)) {
      applyFilter(undefined);
      return;
    }
    applyFilter({ op, val: parsedVal });
  };

  return (
    <div ref={wrapperRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={active ? `Filter ${label} aktif — klik untuk ubah` : `Filter qty ${label}`}
        aria-label={`Filter qty ${label}`}
        className={`p-1 rounded transition-colors cursor-pointer ${
          active
            ? 'bg-indigo-600 text-white shadow-2xs'
            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 dark:hover:text-white dark:hover:bg-slate-700/70'
        }`}
      >
        <Filter className="w-3 h-3" />
      </button>

      {open && (
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full mt-1.5 z-40 w-56 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-2.5 text-left space-y-2 normal-case font-normal ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-extrabold text-slate-800 dark:text-white">
              Filter {label}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {[
              { text: 'Semua', next: undefined },
              { text: '= 0', next: { op: 'EQ' as const, val: 0 } },
              { text: '> 0', next: { op: 'GT' as const, val: 0 } },
              { text: '< 0', next: { op: 'LT' as const, val: 0 } },
            ].map((q) => {
              const isPresetActive =
                q.next === undefined
                  ? !active
                  : filter?.op === q.next.op && filter?.val === q.next.val;
              return (
                <button
                  key={q.text}
                  type="button"
                  onClick={() => applyFilter(q.next)}
                  className={`px-1.5 py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                    isPresetActive
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {q.text}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <select
              value={op}
              onChange={(e) => setOp(e.target.value as QtyFilterOperator)}
              className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="EQ">Sama dengan (=)</option>
              <option value="GT">Lebih besar dari (&gt;)</option>
              <option value="GTE">Minimal (≥)</option>
              <option value="LT">Lebih kecil dari (&lt;)</option>
              <option value="LTE">Maksimal (≤)</option>
              <option value="BETWEEN">Antara (min – max)</option>
            </select>

            <div className={`grid gap-1.5 ${op === 'BETWEEN' ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <input
                type="number"
                inputMode="numeric"
                value={valStr}
                onChange={(e) => setValStr(e.target.value)}
                placeholder={op === 'BETWEEN' ? 'Min' : 'Angka'}
                className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-slate-900 dark:text-white"
              />
              {op === 'BETWEEN' && (
                <input
                  type="number"
                  inputMode="numeric"
                  value={maxStr}
                  onChange={(e) => setMaxStr(e.target.value)}
                  placeholder="Max"
                  className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-slate-900 dark:text-white"
                />
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => applyFilter(undefined)}
              className="px-2 py-1 rounded-lg text-[10.5px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Reset
            </button>
            <button
              type="submit"
              className="px-3 py-1 rounded-lg text-[10.5px] font-extrabold text-white bg-indigo-600 hover:bg-indigo-500 cursor-pointer"
            >
              Terapkan
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

// ----------------------------------------------------------------
// Main Inventory List Component
// Side-by-Side (Desktop: Merged DP Table | Mobile: Grouped Cards)
// Strictly No Discrepancy (Selisih) Column
// ----------------------------------------------------------------
export interface InventoryListProps {
  rows: InventoryAreaRow[];
  sort: InventorySortOption;
  onSort: (s: InventorySortOption) => void;
  onOpen: (sku: string) => void;
  onLoc: (loc: string) => void;
  onAddToCart?: (item: {
    sku: string;
    nama_produk: string;
    size: string;
    available_stock: number;
    locations: Array<{ lokasi: string; qty: number; area?: string }>;
  }, qty?: number) => void;
  onNotify?: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  binReservations?: BinReservationSummary;
  canReleaseReservation?: boolean;
  onReleaseReservationLock?: (params: { noSj: string; sku: string; lokasi?: string }) => Promise<boolean>;
  onReleaseFullSjLock?: (params: { noSj: string }) => Promise<boolean>;
  qtyFilters?: InventoryQtyFilters;
  onChangeQtyFilter?: (col: keyof InventoryQtyFilters, next?: QtyColumnFilter) => void;
  resolveBuilding?: (lokasi: string, area: string) => string;
  resetKey: string;
}

const CHUNK_SIZE = 60;

function computeCartEligibleForGroup(group: InventorySkuGroup) {
  const allRows = group.rows && group.rows.length > 0
    ? group.rows
    : [...(group.commercialAreas || []), ...(group.perbaikanAreas || [])];
  const positiveLocations: Array<{ lokasi: string; qty: number; area?: string }> = [];
  let positiveStock = 0;

  for (const row of allRows) {
    const normalizedArea = row.area === 'Koli' ? 'Kolian' : row.area;
    for (const loc of row.locations || []) {
      const q = Number(loc?.qty) || 0;
      if (loc && loc.lokasi && loc.lokasi !== '-' && q > 0) {
        positiveLocations.push({
          lokasi: loc.lokasi,
          qty: q,
          area: normalizedArea,
        });
        positiveStock += q;
      }
    }
  }

  return { positiveStock, positiveLocations };
}

export const InventoryList: React.FC<InventoryListProps> = React.memo(({
  rows = [],
  sort,
  onSort,
  onOpen,
  onLoc,
  onAddToCart,
  onNotify,
  binReservations,
  canReleaseReservation = false,
  onReleaseReservationLock,
  onReleaseFullSjLock,
  qtyFilters,
  onChangeQtyFilter,
  resolveBuilding,
  resetKey,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(CHUNK_SIZE);
  const [activeLockCellKey, setActiveLockCellKey] = useState<string | null>(null);
  const [releasingLockId, setReleasingLockId] = useState<string | null>(null);
  const [mobileViewMode, setMobileViewMode] = useState<'table' | 'card'>(() => {
    try {
      const saved = localStorage.getItem('wms_inventory_mobile_view_mode');
      if (saved === 'card' || saved === 'table') return saved;
    } catch {}
    return 'table';
  });

  useEffect(() => {
    try {
      localStorage.setItem('wms_inventory_mobile_view_mode', mobileViewMode);
    } catch {}
  }, [mobileViewMode]);

  // Group rows by SKU
  const skuGroups = useMemo(() => {
    return groupRowsBySku(rows);
  }, [rows]);

  // Reset scroll and chunk pagination on search or filter change
  useEffect(() => {
    setVisibleCount(CHUNK_SIZE);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [resetKey]);

  // Infinite scroll trigger when reaching bottom
  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 300) {
      setVisibleCount((prev) => Math.min(prev + CHUNK_SIZE, skuGroups.length));
    }
  }, [skuGroups.length]);

  const displayedGroups = useMemo(() => {
    return skuGroups.slice(0, visibleCount);
  }, [skuGroups, visibleCount]);

  return (
    <div className="space-y-2">
      {/* Mobile View Mode Bar (< md): Switcher Tabel (Default) vs Kartu */}
      <div className="flex md:hidden items-center justify-between gap-2 px-1">
        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
          <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
            {skuGroups.length.toLocaleString('id-ID')}
          </span>{' '}
          SKU · Ketuk produk untuk detail
        </div>
        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 shrink-0">
          <button
            type="button"
            onClick={() => setMobileViewMode('table')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
              mobileViewMode === 'table'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Tabel</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileViewMode('card')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
              mobileViewMode === 'card'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Kartu</span>
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-[calc(100dvh-285px)] sm:h-[calc(100vh-240px)] lg:h-[calc(100vh-225px)] min-h-[420px] overflow-auto border border-slate-200 dark:border-slate-700/90 rounded-2xl bg-white dark:bg-[#0E1420] relative shadow-xs"
      >
      {/* ========================================================
          1. DESKTOP VIEW: TABEL PER LOKASI & KOLOM PRODUK TERPISAH
          Kategori | Nama Produk | Size | SKU | Gedung | Area | DP | Lokasi | Fisik | Dipesan | Tersedia
          ======================================================== */}
      <div className="hidden md:block w-full">
        <table className="w-full table-fixed border-collapse text-left">
          {/* STICKY TABLE HEADER */}
          <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-[#121824] text-slate-600 dark:text-slate-300 text-[10.5px] border-b-2 border-slate-300 dark:border-slate-600 shadow-xs backdrop-blur-xs">
            <tr>
              <th className="py-2 px-1.5 xl:px-2 w-[10%] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Kategori" asc="KATEGORI_ASC" desc="KATEGORI_DESC" sort={sort} onSort={onSort} />
              </th>
              <th className="py-2 px-1.5 xl:px-2 w-[15%] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Nama Produk" asc="NAME_ASC" desc="NAME_DESC" sort={sort} onSort={onSort} />
              </th>
              <th className="py-2 px-1 text-center w-[4.5%] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Size" asc="SIZE_ASC" desc="SIZE_DESC" sort={sort} onSort={onSort} className="justify-center" compact />
              </th>
              <th className="py-2 px-1.5 xl:px-2 w-[13%] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="SKU" asc="SKU_ASC" desc="SKU_DESC" sort={sort} onSort={onSort} />
              </th>
              <th className="py-2 px-1.5 xl:px-2 text-center w-[9%] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Gedung" asc="GEDUNG_ASC" desc="GEDUNG_DESC" sort={sort} onSort={onSort} className="justify-center text-center" compact />
              </th>
              <th className="py-2 px-1.5 xl:px-2 w-[9.5%] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Area" asc="AREA_ASC" desc="AREA_DESC" sort={sort} onSort={onSort} compact />
              </th>
              <th className="py-2 px-1.5 text-center w-[6.5%] bg-blue-50/50 dark:bg-blue-950/20 border-x border-slate-300 dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-center gap-0.5">
                  <SortHead label="DP" asc="DP_ASC" desc="DP_DESC" sort={sort} onSort={onSort} className="justify-center text-blue-700 dark:text-blue-300" compact />
                  <QtyColumnFilterButton
                    label="DP"
                    filter={qtyFilters?.dp}
                    onChange={onChangeQtyFilter ? (n) => onChangeQtyFilter('dp', n) : undefined}
                    align="left"
                  />
                </div>
              </th>
              <th className="py-2 px-1.5 xl:px-2 w-[8.5%] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Lokasi" asc="LOC_ASC" desc="LOC_DESC" sort={sort} onSort={onSort} compact />
              </th>
              <th className="py-2 px-1.5 text-center w-[7%] border-r border-slate-300/80 dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-center gap-0.5">
                  <SortHead label="Fisik" asc="FISIK_ASC" desc="FISIK_DESC" sort={sort} onSort={onSort} className="justify-center" compact />
                  <QtyColumnFilterButton
                    label="Fisik"
                    filter={qtyFilters?.fisik}
                    onChange={onChangeQtyFilter ? (n) => onChangeQtyFilter('fisik', n) : undefined}
                    align="right"
                  />
                </div>
              </th>
              <th className="py-2 px-1.5 text-center w-[8%] border-r border-slate-300/80 dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-center gap-0.5">
                  <SortHead label="Dipesan" asc="DIPESAN_ASC" desc="DIPESAN_DESC" sort={sort} onSort={onSort} className="justify-center text-amber-600 dark:text-amber-400" compact />
                  <QtyColumnFilterButton
                    label="Dipesan"
                    filter={qtyFilters?.dipesan}
                    onChange={onChangeQtyFilter ? (n) => onChangeQtyFilter('dipesan', n) : undefined}
                    align="right"
                  />
                </div>
              </th>
              <th className="py-2 px-1.5 text-center w-[9%]">
                <div className="flex flex-wrap items-center justify-center gap-0.5">
                  <SortHead label="Tersedia" asc="TERSEDIA_ASC" desc="TERSEDIA_DESC" sort={sort} onSort={onSort} className="justify-center text-emerald-600 dark:text-emerald-400" compact />
                  <QtyColumnFilterButton
                    label="Tersedia"
                    filter={qtyFilters?.tersedia}
                    onChange={onChangeQtyFilter ? (n) => onChangeQtyFilter('tersedia', n) : undefined}
                    align="right"
                  />
                </div>
              </th>
            </tr>
          </thead>

          {/* TABLE BODY (1 Baris = 1 Lokasi, Kolom Produk Terpisah) */}
          {displayedGroups.map((group) => {
            const totalSkuLocRows = group.comparisonBlocks.reduce(
              (acc, b) =>
                acc +
                b.rows.reduce(
                  (s, r) => s + (r.locations && r.locations.length > 0 ? r.locations.length : 1),
                  0
                ),
              0
            );
            const { positiveStock, positiveLocations } = computeCartEligibleForGroup(group);
            let emittedSkuRows = 0;

            return (
              <tbody
                key={group.sku}
                className="border-b-2 border-slate-300 dark:border-slate-600 hover:bg-slate-50/70 dark:hover:bg-[#131b2a]/70 transition-colors"
              >
                {group.comparisonBlocks.map((block) => {
                  const style = COMPARISON_BLOCK_STYLES[block.color] || COMPARISON_BLOCK_STYLES.blue;
                  const isFisikOnlyBlock = block.channelsText === 'Fisik Saja' && block.dp === 0;
                  const blockLocRows = block.rows.reduce(
                    (s, r) => s + (r.locations && r.locations.length > 0 ? r.locations.length : 1),
                    0
                  );
                  let emittedBlockRows = 0;

                  return block.rows.map((row) => {
                    const locEntries =
                      row.locations && row.locations.length > 0
                        ? row.locations
                        : [{ lokasi: '-', qty: row.qty }];
                    const areaNorm = (row.area || '').trim().toUpperCase();
                    const isDoNotPickArea =
                      areaNorm === 'STAGING' ||
                      areaNorm === 'PERBAIKAN' ||
                      areaNorm === 'ANOMALI' ||
                      areaNorm === 'SORTIR' ||
                      (getRegisteredAreaRule(row.area)?.pickingPriority ?? 1) >= 6;

                    return locEntries.map((loc, locIdx) => {
                      const isFirstInSku = emittedSkuRows === 0;
                      const isFirstInBlock = emittedBlockRows === 0;
                      const isFirstInAreaRow = locIdx === 0;
                      emittedSkuRows++;
                      emittedBlockRows++;

                      const locCode = String(loc.lokasi || '-').trim().toUpperCase();
                      const hasValidLoc = locCode !== '-' && locCode !== '';
                      const isLocationPickable =
                        hasValidLoc && !isDoNotPickArea && getPickingPriority(locCode, row.area) <= 4;

                      const lockKey = buildSkuLocReservationKey(group.sku, locCode);
                      const binEntry = hasValidLoc ? binReservations?.bySkuLoc.get(lockKey) : undefined;
                      const reservedQty = hasValidLoc && areaNorm !== 'STAGING' ? binEntry?.totalQty || 0 : 0;
                      const availableQty = isLocationPickable
                        ? Math.max(0, (Number(loc.qty) || 0) - reservedQty)
                        : null;
                      const isLockPopoverOpen = activeLockCellKey === `${row.id}__${locCode}`;

                      return (
                        <tr
                          key={`${row.id}__${locCode}_${locIdx}`}
                          className={`border-b border-slate-200 dark:border-slate-700/70 ${style.rowBg}`}
                        >
                          {/* 4 Kolom Produk Terpisah (Kategori | Nama Produk | Size | SKU) */}
                          {isFirstInSku && (
                            <>
                              <td
                                rowSpan={totalSkuLocRows}
                                className="py-2 px-1.5 xl:px-2 align-top border-r border-slate-200 dark:border-slate-700/70 bg-white/40 dark:bg-transparent"
                                title={group.kategori || '-'}
                              >
                                <span className="text-[10.5px] font-mono font-semibold uppercase text-slate-600 dark:text-slate-300 leading-tight [overflow-wrap:anywhere] block">
                                  {group.kategori || '-'}
                                </span>
                              </td>

                              <td
                                rowSpan={totalSkuLocRows}
                                className="py-2 px-1.5 xl:px-2 align-top border-r border-slate-200 dark:border-slate-700/70 bg-white/40 dark:bg-transparent"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpen(group.sku)}
                                  className="text-left w-full group cursor-pointer"
                                  title={`${group.produk} — Klik untuk audit SKU & riwayat mutasi`}
                                >
                                  <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 leading-snug break-words transition-colors">
                                    {group.produk}
                                  </div>
                                  {(group.isCorruptedSkuFlag || group.isMissingMaster) && (
                                    <span
                                      className="inline-block mt-1 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[9.5px] font-extrabold"
                                      title="SKU tidak terdaftar di Master Produk (kemungkinan salah scan barcode)"
                                    >
                                      {group.isCorruptedSkuFlag ? 'SKU Rusak' : 'Tanpa Master'}
                                    </span>
                                  )}
                                </button>
                              </td>

                              <td
                                rowSpan={totalSkuLocRows}
                                className="py-2 px-1 align-top text-center border-r border-slate-200 dark:border-slate-700/70 bg-white/40 dark:bg-transparent"
                              >
                                <span className="inline-block px-1.5 py-0.5 rounded font-mono text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                  {group.size ? group.size : '-'}
                                </span>
                              </td>

                              <td
                                rowSpan={totalSkuLocRows}
                                className="py-2 px-1.5 xl:px-2 align-top border-r border-slate-200 dark:border-slate-700/70 bg-white/40 dark:bg-transparent"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  <span
                                    className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 break-all leading-tight"
                                    title={group.sku}
                                  >
                                    {group.sku}
                                  </span>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    {onAddToCart && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (positiveStock <= 0) {
                                            if (onNotify) onNotify(`Belum ada stok fisik positif untuk ${group.produk} di area yang ditampilkan`, 'warning');
                                            return;
                                          }
                                          onAddToCart({
                                            sku: group.sku,
                                            nama_produk: group.produk,
                                            size: group.size,
                                            available_stock: positiveStock,
                                            locations: positiveLocations,
                                          }, 1);
                                        }}
                                        title={positiveStock > 0 ? `Tambah ke Keranjang Order Picking (${positiveStock} pcs tersedia)` : 'Belum ada stok fisik positif di rak'}
                                        className={`p-1 rounded transition-colors ${
                                          positiveStock > 0
                                            ? 'text-slate-400 hover:text-emerald-500 cursor-pointer'
                                            : 'text-slate-300 dark:text-slate-700 opacity-30 cursor-not-allowed'
                                        }`}
                                      >
                                        <ShoppingCart className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onOpen(group.sku)}
                                      title="Audit kartu SKU & riwayat mutasi"
                                      className="p-1 text-slate-400 hover:text-amber-500 rounded transition-colors cursor-pointer"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </>
                          )}

                          {/* Gedung Cell (per lokasi) */}
                          <td className="py-1.5 px-1.5 align-middle text-center border-r border-slate-200 dark:border-slate-700/70">
                            {(() => {
                              const buildingLabel = resolveBuilding
                                ? resolveBuilding(locCode, row.area)
                                : '-';
                              if (!buildingLabel || buildingLabel === '-') {
                                return <span className="text-[11px] text-slate-300 dark:text-slate-600">-</span>;
                              }
                              const bUp = buildingLabel.toUpperCase();
                              const badgeCls = bUp.includes('2')
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
                                : bUp.includes('BLOK') || bUp.includes('F')
                                ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                                : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
                              return (
                                <span
                                  className={`inline-block max-w-full align-middle px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-normal break-words text-center leading-tight ${badgeCls}`}
                                  title={`Gedung: ${buildingLabel}`}
                                >
                                  {buildingLabel}
                                </span>
                              );
                            })()}
                          </td>

                          {/* Area Badge (merged across locations in the same area row) */}
                          {isFirstInAreaRow && (
                            <td
                              rowSpan={locEntries.length}
                              className="py-1.5 px-1.5 align-middle text-center border-r border-slate-200 dark:border-slate-700/70"
                            >
                              <AreaBadge area={row.area} compact />
                            </td>
                          )}

                          {/* DealPOS Cell (merged across all location rows in this comparison block) */}
                          {isFirstInBlock && (
                            <td
                              rowSpan={blockLocRows}
                              className={`py-1.5 px-1.5 align-middle text-center font-mono text-sm font-black border-x border-slate-300/80 dark:border-slate-700 ${style.dpCellDesktop}`}
                              title={
                                isFisikOnlyBlock
                                  ? `${block.label} (Fisik saja — belum dikaitkan dengan channel DealPOS)`
                                  : `${block.label} · DealPOS (${block.channelsText}): ${block.dp.toLocaleString('id-ID')} pcs`
                              }
                            >
                              {isFisikOnlyBlock ? (
                                <span className="text-xs font-semibold opacity-50">—</span>
                              ) : block.dp < 0 ? (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-rose-100/90 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300/80 dark:border-rose-800">
                                  {block.dp.toLocaleString('id-ID')}
                                </span>
                              ) : (
                                block.dp.toLocaleString('id-ID')
                              )}
                            </td>
                          )}

                          {/* Lokasi Cell (1 lokasi per baris) */}
                          <td className="py-1.5 px-1.5 align-middle border-r border-slate-200 dark:border-slate-700/70">
                            {!hasValidLoc ? (
                              <span className="text-[11px] italic text-slate-300 dark:text-slate-600">-</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onLoc(loc.lokasi)}
                                title={`Cetak / Ekspor Lokasi ${loc.lokasi} (${loc.qty} pcs)`}
                                className={`inline-flex items-center justify-center max-w-full whitespace-normal break-all text-center leading-tight gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-mono font-bold border transition-colors shadow-2xs cursor-pointer ${style.locBtn}`}
                              >
                                <span>{loc.lokasi}</span>
                              </button>
                            )}
                          </td>

                          {/* Fisik Cell (per lokasi) */}
                          <td className="py-1.5 px-1.5 align-middle text-center border-r border-slate-200 dark:border-slate-700/70 font-mono tabular-nums">
                            <QtyCell v={loc.qty} isBold />
                          </td>

                          {/* Dipesan Cell (ATP Bin Reservation + Rincian & Lepas Kunci) */}
                          <td className="py-1.5 px-1.5 align-middle text-center border-r border-slate-200 dark:border-slate-700/70 relative font-mono tabular-nums">
                            {!isLocationPickable && reservedQty === 0 ? (
                              <span className="text-slate-300 dark:text-slate-600 text-[11px]">—</span>
                            ) : reservedQty > 0 ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveLockCellKey((prev) =>
                                      prev === `${row.id}__${locCode}` ? null : `${row.id}__${locCode}`
                                    )
                                  }
                                  title={isLockPopoverOpen ? undefined : 'Klik untuk lihat rincian dokumen pengunci & Lepas Kunci'}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-black bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer"
                                >
                                  <Lock className="w-3 h-3 shrink-0" />
                                  <span>{reservedQty.toLocaleString('id-ID')}</span>
                                </button>

                                {isLockPopoverOpen && binEntry && (
                                  <div className="absolute right-0 top-full mt-1 z-30 w-80 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-3 text-left space-y-2">
                                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                                      <div className="text-[11px] font-extrabold text-slate-900 dark:text-white">
                                        Rincian Dipesan · {locCode}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setActiveLockCellKey(null)}
                                        className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                                      {binEntry.holders.map((h) => {
                                        const lockItemId = `${h.no_sj}__${group.sku}__${locCode}`;
                                        const fullSjLockId = `${h.no_sj}__FULL_SJ`;
                                        return (
                                          <div
                                            key={h.no_sj}
                                            className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1.5"
                                          >
                                            <div className="min-w-0">
                                              <div className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                                                {h.no_sj}
                                              </div>
                                              <div className="text-[10px] text-slate-500">
                                                {h.qty} pcs · {h.status}
                                              </div>
                                            </div>
                                            {canReleaseReservation && (onReleaseReservationLock || onReleaseFullSjLock) && (
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                {onReleaseReservationLock && (
                                                  <button
                                                    type="button"
                                                    disabled={releasingLockId === lockItemId || releasingLockId === fullSjLockId}
                                                    onClick={async () => {
                                                      setReleasingLockId(lockItemId);
                                                      await onReleaseReservationLock({
                                                        noSj: h.no_sj,
                                                        sku: group.sku,
                                                        lokasi: locCode,
                                                      });
                                                      setReleasingLockId(null);
                                                      setActiveLockCellKey(null);
                                                    }}
                                                    className="px-2 py-1 rounded-md text-[10px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                                  >
                                                    <Unlock className="w-3 h-3" />
                                                    <span>Lepas SKU Ini</span>
                                                  </button>
                                                )}
                                                {onReleaseFullSjLock && (
                                                  <button
                                                    type="button"
                                                    disabled={releasingLockId === lockItemId || releasingLockId === fullSjLockId}
                                                    onClick={async () => {
                                                      setReleasingLockId(fullSjLockId);
                                                      await onReleaseFullSjLock({ noSj: h.no_sj });
                                                      setReleasingLockId(null);
                                                      setActiveLockCellKey(null);
                                                    }}
                                                    className="px-2 py-1 rounded-md text-[10px] font-bold bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                                  >
                                                    <Unlock className="w-3 h-3" />
                                                    <span>Lepas 1 SJ</span>
                                                  </button>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="font-mono text-xs text-slate-400 dark:text-slate-500">0</span>
                            )}
                          </td>

                          {/* Tersedia Cell (Fisik - Dipesan untuk rak pickable; '—' untuk Staging/Perbaikan) */}
                          <td className="py-1.5 px-1.5 align-middle text-center font-mono tabular-nums">
                            {availableQty === null ? (
                              <span
                                className="inline-flex items-center justify-center max-w-full whitespace-normal break-words text-center leading-tight px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                                title={
                                  areaNorm === 'STAGING'
                                    ? 'Lokasi Staging (meja packing / cek SJ) tidak ikut stok tersedia picking'
                                    : 'Area ini dikecualikan dari picking otomatis'
                                }
                              >
                                {areaNorm === 'STAGING' ? 'Staging' : 'Jangan Pick'}
                              </span>
                            ) : availableQty > 0 ? (
                              <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                                {availableQty.toLocaleString('id-ID')}
                              </span>
                            ) : (
                              <span className="text-xs font-bold text-rose-500 dark:text-rose-400">0</span>
                            )}
                          </td>
                        </tr>
                      );
                    });
                  });
                })}
              </tbody>
            );
          })}
        </table>
      </div>

      {/* ========================================================
          2A. MOBILE APP LIST (< md, DEFAULT): DAFTAR STOK NATIVE SELULER
          Zero vertical gridlines, zero rowSpan voids, hairline dividers,
          3-line product hierarchy + wrapped clickable location chips
          ======================================================== */}
      {mobileViewMode === 'table' && (
        <div className="block md:hidden w-full bg-white dark:bg-[#0E1420]">
          {/* Sticky Native Sort Strip */}
          <div className="sticky top-0 z-20 flex items-center justify-between gap-2 px-3.5 py-2 bg-slate-50/95 dark:bg-[#121824]/95 border-b border-slate-200/80 dark:border-slate-800 backdrop-blur-xs text-[10.5px] text-slate-500 dark:text-slate-400">
            <SortHead label="Produk & SKU" asc="NAME_ASC" desc="NAME_DESC" sort={sort} onSort={onSort} compact />
            <div className="flex items-center gap-3 shrink-0">
              <SortHead
                label="DP"
                asc="DP_ASC"
                desc="DP_DESC"
                sort={sort}
                onSort={onSort}
                compact
                className="text-blue-600 dark:text-blue-400"
              />
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <SortHead label="Fisik" asc="FISIK_ASC" desc="FISIK_DESC" sort={sort} onSort={onSort} compact />
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {displayedGroups.map((group) => {
              const { positiveStock, positiveLocations } = computeCartEligibleForGroup(group);
              const cleanSize =
                group.size && group.size !== '-' && group.size !== 'Default' && !isCorruptedColorCodeSize(group.size)
                  ? group.size
                  : '';

              return (
                <div
                  key={`m-${group.sku}`}
                  className="px-3.5 py-3 space-y-2.5 active:bg-slate-50/70 dark:active:bg-slate-800/30 transition-colors"
                >
                  {/* Row Header: Product + Size + SKU + Cart Action */}
                  <div className="flex items-start justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpen(group.sku)}
                      className="text-left min-w-0 flex-1 cursor-pointer active:opacity-75"
                    >
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {group.produk}
                        </span>
                        {cleanSize && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 leading-none">
                            {cleanSize}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                        <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                          {group.sku}
                        </span>
                        {group.kategori && (
                          <>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <span className="truncate">{group.kategori}</span>
                          </>
                        )}
                        {(group.isCorruptedSkuFlag || group.isMissingMaster) && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[9.5px] font-bold">
                            {group.isCorruptedSkuFlag ? 'SKU Rusak' : 'Tanpa Master'}
                          </span>
                        )}
                      </div>
                    </button>

                    {onAddToCart && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (positiveStock <= 0) {
                            if (onNotify) {
                              onNotify(
                                `Belum ada stok fisik positif untuk ${group.produk} di area yang ditampilkan`,
                                'warning'
                              );
                            }
                            return;
                          }
                          onAddToCart(
                            {
                              sku: group.sku,
                              nama_produk: group.produk,
                              size: group.size,
                              available_stock: positiveStock,
                              locations: positiveLocations,
                            },
                            1
                          );
                        }}
                        title={
                          positiveStock > 0
                            ? `Tambah ke Keranjang Order Picking (${positiveStock} pcs tersedia)`
                            : 'Belum ada stok fisik positif di rak'
                        }
                        aria-label={`Tambah ${group.produk} ke keranjang`}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                          positiveStock > 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 active:scale-95 cursor-pointer'
                            : 'bg-slate-50 dark:bg-slate-800/40 text-slate-300 dark:text-slate-700 cursor-not-allowed'
                        }`}
                      >
                        <ShoppingCart className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Comparison Blocks: Clean Grouped Rows with DP / Fisik Metrics & Location Chips */}
                  <div className="space-y-1.5">
                    {group.comparisonBlocks.map((block, bIdx) => {
                      const style = COMPARISON_BLOCK_STYLES[block.color] || COMPARISON_BLOCK_STYLES.blue;
                      const isFisikOnlyBlock = block.channelsText === 'Fisik Saja' && block.dp === 0;
                      const blockFisikTotal = block.rows.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);

                      return (
                        <div
                          key={`mb-${group.sku}-${bIdx}`}
                          className="rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800/80 px-2.5 py-2 space-y-1.5"
                        >
                          {/* Block Summary Strip: Channel Label vs DP & Fisik */}
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-slate-500 dark:text-slate-400 truncate">
                              {block.label}
                            </span>
                            <div className="flex items-center gap-2.5 font-mono tabular-nums shrink-0">
                              <span className="text-slate-400">
                                DP{' '}
                                <strong
                                  className={
                                    isFisikOnlyBlock
                                      ? 'text-slate-400 font-semibold'
                                      : block.dp < 0
                                      ? 'text-rose-600 dark:text-rose-400 font-bold'
                                      : 'text-blue-600 dark:text-blue-400 font-bold'
                                  }
                                >
                                  {isFisikOnlyBlock ? '—' : block.dp.toLocaleString('id-ID')}
                                </strong>
                              </span>
                              <span className="text-slate-300 dark:text-slate-700">·</span>
                              <span className="text-slate-400">
                                Fisik{' '}
                                <strong
                                  className={
                                    blockFisikTotal > 0
                                      ? 'text-slate-900 dark:text-white font-bold'
                                      : blockFisikTotal < 0
                                      ? 'text-rose-600 dark:text-rose-400 font-bold'
                                      : 'text-slate-400 font-semibold'
                                  }
                                >
                                  {blockFisikTotal.toLocaleString('id-ID')}
                                </strong>
                              </span>
                            </div>
                          </div>

                          {/* Area & Location Chips */}
                          <div className="space-y-1.5">
                            {block.rows.map((row) => (
                              <div key={`mr-${row.id}`} className="flex flex-wrap items-center gap-1.5">
                                <AreaBadge area={row.area} compact />
                                {row.locations.length === 0 ? (
                                  <span className="text-[10.5px] font-mono text-slate-400">
                                    Tanpa rak ({row.qty})
                                  </span>
                                ) : (
                                  row.locations.map((loc) => {
                                    const locCode = String(loc.lokasi || '-').trim().toUpperCase();
                                    const areaUp = (row.area || '').trim().toUpperCase();
                                    const isDoNotPick =
                                      areaUp === 'STAGING' ||
                                      areaUp === 'PERBAIKAN' ||
                                      areaUp === 'ANOMALI' ||
                                      areaUp === 'SORTIR' ||
                                      getPickingPriority(locCode, row.area) >= 6;
                                    const resQty =
                                      areaUp !== 'STAGING'
                                        ? binReservations?.bySkuLoc.get(buildSkuLocReservationKey(group.sku, locCode))?.totalQty || 0
                                        : 0;
                                    const availQty = !isDoNotPick ? Math.max(0, (Number(loc.qty) || 0) - resQty) : null;
                                    return (
                                      <button
                                        key={loc.lokasi}
                                        type="button"
                                        onClick={() => onLoc(loc.lokasi)}
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold border active:scale-95 cursor-pointer leading-none ${style.locBtn}`}
                                      >
                                        <span>{loc.lokasi}</span>
                                        <span className={`font-extrabold ${style.locQty}`}>
                                          {areaUp === 'STAGING'
                                            ? `${loc.qty}·Stg`
                                            : isDoNotPick
                                              ? resQty > 0
                                                ? `${loc.qty}·P:${resQty}`
                                                : `${loc.qty}`
                                              : resQty > 0
                                                ? `${loc.qty} (T:${availQty})`
                                                : `${loc.qty}`}
                                        </span>
                                      </button>
                                    );
                                  })
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================
          2B. MOBILE CARD VIEW (< md, OPSIONAL): KARTU INVENTORI HP
          Setiap SKU menjadi 1 kartu dengan blok perbandingan:
          - Blok Siap Jual (Marketplace)
          - Blok Area Perbaikan (QC, Cuci, Permak, Defect)
          ======================================================== */}
      {mobileViewMode === 'card' && (
      <div className="block md:hidden p-2.5 space-y-3">
        {displayedGroups.map((group) => {
          return (
            <div
              key={group.sku}
              className="bg-white dark:bg-[#131b2a] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-xs space-y-2.5"
            >
              {/* Header Kartu: Nama Produk, Variant, SKU */}
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-2">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs text-slate-900 dark:text-slate-100 leading-tight">
                    {group.produk}
                  </div>
                  {(group.isCorruptedSkuFlag || group.isMissingMaster) && (
                    <span
                      className="inline-block mt-1 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[9.5px] font-extrabold"
                      title="SKU tidak terdaftar di Master Produk (kemungkinan salah scan barcode)"
                    >
                      {group.isCorruptedSkuFlag ? 'SKU Rusak' : 'Tanpa Master'}
                    </span>
                  )}
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[10px] font-mono uppercase text-slate-400">
                      {group.kategori}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-mono text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                      {group.sku}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-md font-mono text-[11px] font-black bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                    {group.size}
                  </span>
                  {onAddToCart && (() => {
                    const { positiveStock, positiveLocations } = computeCartEligibleForGroup(group);

                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (positiveStock <= 0) {
                            if (onNotify) onNotify(`Belum ada stok fisik positif untuk ${group.produk} di area yang ditampilkan`, 'warning');
                            return;
                          }
                          onAddToCart({
                            sku: group.sku,
                            nama_produk: group.produk,
                            size: group.size,
                            available_stock: positiveStock,
                            locations: positiveLocations,
                          }, 1);
                        }}
                        className={`p-1.5 rounded-lg transition-colors ${
                          positiveStock > 0
                            ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400 cursor-pointer'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600 opacity-40 cursor-not-allowed'
                        }`}
                        title={positiveStock > 0 ? `Tambah ke Keranjang Order Picking (${positiveStock} pcs tersedia)` : 'Belum ada stok fisik positif di rak'}
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => onOpen(group.sku)}
                    className="p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg text-slate-500 hover:text-amber-500 transition-colors cursor-pointer"
                    title="Buka Kartu SKU"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Blok Komparasi Dinamis (Sesuai Setup Komparasi DealPOS) */}
              {group.comparisonBlocks.map((block) => {
                const style = COMPARISON_BLOCK_STYLES[block.color] || COMPARISON_BLOCK_STYLES.blue;
                const isPerb = block.id === 'comp_perbaikan' || block.label.toLowerCase().includes('perbaikan');
                const isFisikOnlyBlock = block.channelsText === 'Fisik Saja' && block.dp === 0;

                return (
                  <div
                    key={block.id}
                    className={`rounded-xl border p-2.5 space-y-2 ${style.cardBox}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className={`flex items-center gap-1.5 text-[11px] font-bold min-w-0 ${style.cardTitle}`}>
                        {isPerb ? (
                          <Wrench className={`w-3.5 h-3.5 shrink-0 ${style.cardIcon}`} />
                        ) : (
                          <Package className={`w-3.5 h-3.5 shrink-0 ${style.cardIcon}`} />
                        )}
                        <span className="uppercase truncate">{block.label}</span>
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black font-mono shrink-0 ${
                          !isFisikOnlyBlock && block.dp < 0
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300/80 dark:border-rose-800'
                            : style.cardDpBadge
                        }`}
                        title={block.channelsText}
                      >
                        {isFisikOnlyBlock ? (
                          <span className="text-[10px] font-bold">Fisik Saja</span>
                        ) : (
                          <>
                            <span className="text-[9px] font-bold opacity-75">DP:</span>
                            <span>{block.dp.toLocaleString('id-ID')} pcs</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {block.rows.map((row) => (
                        <div
                          key={row.id}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-1.5 bg-white/80 dark:bg-[#0E1420]/80 rounded-lg border ${style.cardRowBorder}`}
                        >
                          <div className="flex items-center justify-between sm:justify-start gap-2">
                            <AreaBadge area={row.area} />
                            <span className="font-mono text-xs font-black text-slate-800 dark:text-slate-100">
                              {row.qty.toLocaleString('id-ID')} pcs
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            {row.locations.length === 0 ? (
                              <span className="text-[10px] italic text-slate-400">Tidak ada rak tercatat</span>
                            ) : (
                              row.locations.map((loc) => (
                                <button
                                  key={loc.lokasi}
                                  type="button"
                                  onClick={() => onLoc(loc.lokasi)}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${style.locBtn}`}
                                >
                                  <span>{loc.lokasi}</span>
                                  <span className={`font-extrabold ${style.locQty}`}>
                                    ({loc.qty})
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      )}

      {/* FOOTER PAGINATION / SCROLL INDICATOR */}
      {displayedGroups.length < skuGroups.length && (
        <div className="p-3 text-center border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.min(prev + CHUNK_SIZE * 2, skuGroups.length))}
            className="px-4 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-xl hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-all cursor-pointer"
          >
            Muat Lebih Banyak ({displayedGroups.length.toLocaleString('id-ID')} dari {skuGroups.length.toLocaleString('id-ID')} SKU)
          </button>
        </div>
      )}
      </div>
    </div>
  );
});

export default InventoryList;
