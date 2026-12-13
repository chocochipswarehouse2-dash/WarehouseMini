import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ExternalLink, LayoutGrid, MapPin, Package, Table2, Wrench, Boxes, ShoppingCart } from 'lucide-react';
import {
  type InventoryAreaRow,
  type InventorySkuGroup,
  type InventorySortOption,
  groupRowsBySku,
} from './inventoryModel';
import { isCorruptedColorCodeSize } from '../../utils/sortUtils';
import { getRegisteredAreaRule } from '../../services/supabase';
import type { RackZoneColor } from '../../services/rackCapacityService';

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
      className={`inline-flex items-center justify-center rounded border font-bold tracking-wide uppercase leading-none ${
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
      className={`flex items-center ${compact ? 'gap-0.5' : 'gap-1'} font-extrabold uppercase hover:text-indigo-600 dark:hover:text-amber-400 cursor-pointer transition-colors whitespace-nowrap ${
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

export const InventoryList: React.FC<InventoryListProps> = ({
  rows = [],
  sort,
  onSort,
  onOpen,
  onLoc,
  onAddToCart,
  onNotify,
  resetKey,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(CHUNK_SIZE);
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
          1. DESKTOP VIEW: SIDE-BY-SIDE TABLE DENGAN CELL MERGED
          Sesuai Blueprint Blueprint Spreadsheet:
          Product | Variant | Code | Area | DP (Merged) | Fisik | Lokasi
          ======================================================== */}
      <div className="hidden md:block min-w-[880px]">
        <table className="w-full border-collapse text-left lg:table-fixed">
          {/* STICKY TABLE HEADER */}
          <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-[#121824] text-slate-600 dark:text-slate-300 text-[10.5px] border-b-2 border-slate-300 dark:border-slate-600 shadow-xs backdrop-blur-xs">
            <tr>
              <th className="py-2.5 px-3 w-[24%] min-w-[180px] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Product" asc="NAME_ASC" desc="NAME_DESC" sort={sort} onSort={onSort} />
              </th>
              <th className="py-2.5 px-2 text-center w-[6%] min-w-[60px] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Variant" asc="SIZE_ASC" desc="SIZE_DESC" sort={sort} onSort={onSort} className="justify-center" />
              </th>
              <th className="py-2.5 px-3 w-[16%] min-w-[130px] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Code" asc="SKU_ASC" desc="SKU_DESC" sort={sort} onSort={onSort} />
              </th>
              <th className="py-2.5 px-2.5 w-[12%] min-w-[110px] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Area" asc="AREA_ASC" desc="AREA_DESC" sort={sort} onSort={onSort} />
              </th>
              <th className="py-2.5 px-3 text-center w-[8%] min-w-[70px] bg-blue-50/50 dark:bg-blue-950/20 border-x border-slate-300 dark:border-slate-700">
                <SortHead label="DP" asc="DP_ASC" desc="DP_DESC" sort={sort} onSort={onSort} className="justify-center text-blue-700 dark:text-blue-300" />
              </th>
              <th className="py-2.5 px-3 text-center w-[8%] min-w-[70px] border-r border-slate-300/80 dark:border-slate-700">
                <SortHead label="Fisik" asc="FISIK_ASC" desc="FISIK_DESC" sort={sort} onSort={onSort} className="justify-center" />
              </th>
              <th className="py-2.5 px-3 w-[26%] min-w-[180px]">
                <span className="font-extrabold uppercase text-[10.5px] text-slate-500 dark:text-slate-400">
                  Lokasi Rak
                </span>
              </th>
            </tr>
          </thead>

          {/* TABLE BODY (Per SKU Group — Dinamis per Kelompok Komparasi DealPOS) */}
          {displayedGroups.map((group) => {
            const totalSkuRows = group.comparisonBlocks.reduce((acc, b) => acc + b.rows.length, 0);
            const { positiveStock, positiveLocations } = computeCartEligibleForGroup(group);
            let emittedRows = 0;

            return (
              <tbody
                key={group.sku}
                className="border-b-2 border-slate-300 dark:border-slate-600 hover:bg-slate-50/70 dark:hover:bg-[#131b2a]/70 transition-colors"
              >
                {group.comparisonBlocks.map((block) => {
                  const style = COMPARISON_BLOCK_STYLES[block.color] || COMPARISON_BLOCK_STYLES.blue;
                  const isFisikOnlyBlock = block.channelsText === 'Fisik Saja' && block.dp === 0;

                  return block.rows.map((row, idx) => {
                    const isFirstInSku = emittedRows === 0;
                    emittedRows++;

                    return (
                      <tr
                        key={row.id}
                        className={`border-b border-slate-200 dark:border-slate-700/70 ${style.rowBg}`}
                      >
                        {/* Kolom Product, Variant, Code SPAN across seluruh baris SKU */}
                        {isFirstInSku && (
                          <>
                            <td
                              rowSpan={totalSkuRows}
                              className="py-2.5 px-3 align-top border-r border-slate-200 dark:border-slate-700/70 bg-white/40 dark:bg-transparent"
                            >
                              <button
                                type="button"
                                onClick={() => onOpen(group.sku)}
                                className="text-left w-full group cursor-pointer"
                                title={`${group.produk} — Klik untuk audit SKU & riwayat mutasi`}
                              >
                                <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 leading-snug line-clamp-2 transition-colors">
                                  {group.produk}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono uppercase tracking-tight mt-0.5 truncate">
                                  {group.kategori}
                                </div>
                              </button>
                            </td>

                            <td
                              rowSpan={totalSkuRows}
                              className="py-2.5 px-2 align-top text-center border-r border-slate-200 dark:border-slate-700/70 bg-white/40 dark:bg-transparent"
                            >
                              <span className="inline-block px-1.5 py-0.5 rounded font-mono text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                {group.size ? group.size : '-'}
                              </span>
                            </td>

                            <td
                              rowSpan={totalSkuRows}
                              className="py-2.5 px-3 align-top border-r border-slate-200 dark:border-slate-700/70 bg-white/40 dark:bg-transparent"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 truncate"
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

                        {/* Area Badge */}
                        <td className="py-2 px-2.5 align-middle border-r border-slate-200 dark:border-slate-700/70">
                          <AreaBadge area={row.area} />
                        </td>

                        {/* DealPOS Cell (MERGED SPAN across all rows in this comparison block) */}
                        {idx === 0 && (
                          <td
                            rowSpan={block.rows.length}
                            className={`py-2 px-3 align-middle text-center font-mono text-sm font-black border-x border-slate-300/80 dark:border-slate-700 ${style.dpCellDesktop}`}
                            title={
                              isFisikOnlyBlock
                                ? `${block.label} (Fisik saja — belum dikaitkan dengan channel DealPOS)`
                                : `${block.label} · DealPOS (${block.channelsText}): ${block.dp.toLocaleString('id-ID')} pcs`
                            }
                          >
                            {isFisikOnlyBlock ? (
                              <span className="text-xs font-semibold opacity-50">—</span>
                            ) : (
                              block.dp.toLocaleString('id-ID')
                            )}
                          </td>
                        )}

                        {/* Fisik Cell */}
                        <td className="py-2 px-3 align-middle text-center border-r border-slate-200 dark:border-slate-700/70">
                          <QtyCell v={row.qty} isBold />
                        </td>

                        {/* Lokasi Rak Cell */}
                        <td className="py-2 px-3 align-middle">
                          <div className="flex flex-wrap gap-1.5 items-center">
                            {row.locations.length === 0 ? (
                              <span className="text-[11px] italic text-slate-300 dark:text-slate-600">-</span>
                            ) : (
                              row.locations.map((loc) => (
                                <button
                                  key={loc.lokasi}
                                  type="button"
                                  onClick={() => onLoc(loc.lokasi)}
                                  title={`Cetak / Ekspor Rak ${loc.lokasi} (${loc.qty} pcs)`}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border transition-colors shadow-2xs cursor-pointer ${style.locBtn}`}
                                >
                                  <span>{loc.lokasi}</span>
                                  <span className={`text-[10px] font-extrabold ${style.locQty}`}>
                                    ({loc.qty})
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            );
          })}
        </table>
      </div>

      {/* ========================================================
          2A. MOBILE TABLE VIEW (< md, DEFAULT): TABEL RINGKAS SELULER
          4 Kolom Proporsional (Tanpa Scroll Horizontal):
          Produk & SKU | DP | Fisik | Area & Rak
          ======================================================== */}
      {mobileViewMode === 'table' && (
        <div className="block md:hidden w-full">
          <table className="w-full table-fixed border-collapse text-left">
            <thead className="sticky top-0 z-20 bg-slate-100/95 dark:bg-[#121824]/95 text-slate-600 dark:text-slate-300 text-[10px] border-b border-slate-300 dark:border-slate-700 backdrop-blur-xs">
              <tr>
                <th className="py-2 pl-2.5 pr-1.5 w-[44%] border-r border-slate-200/80 dark:border-slate-700/80">
                  <SortHead label="Produk" asc="NAME_ASC" desc="NAME_DESC" sort={sort} onSort={onSort} compact />
                </th>
                <th className="py-2 px-1 w-[13%] text-center bg-blue-50/60 dark:bg-blue-950/25 border-r border-slate-200/80 dark:border-slate-700/80">
                  <SortHead
                    label="DP"
                    asc="DP_ASC"
                    desc="DP_DESC"
                    sort={sort}
                    onSort={onSort}
                    compact
                    className="justify-center text-blue-700 dark:text-blue-300"
                  />
                </th>
                <th className="py-2 px-1 w-[13%] text-center border-r border-slate-200/80 dark:border-slate-700/80">
                  <SortHead
                    label="Fisik"
                    asc="FISIK_ASC"
                    desc="FISIK_DESC"
                    sort={sort}
                    onSort={onSort}
                    compact
                    className="justify-center"
                  />
                </th>
                <th className="py-2 pl-1.5 pr-2 w-[30%]">
                  <SortHead label="Area & Rak" asc="AREA_ASC" desc="AREA_DESC" sort={sort} onSort={onSort} compact />
                </th>
              </tr>
            </thead>

            {displayedGroups.map((group) => {
              const totalSkuRows = group.comparisonBlocks.reduce((acc, b) => acc + b.rows.length, 0);
              const { positiveStock, positiveLocations } = computeCartEligibleForGroup(group);
              const cleanSize = group.size && group.size !== '-' && !isCorruptedColorCodeSize(group.size) ? group.size : '';
              let emittedRows = 0;

              const renderProductCell = (rowSpanCount: number) => (
                <td
                  rowSpan={rowSpanCount}
                  className="py-2 pl-2.5 pr-1.5 align-top border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0E1420]"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpen(group.sku)}
                      className="text-left w-full min-w-0 active:opacity-70 cursor-pointer"
                    >
                      <div className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                        <span>{group.produk}</span>
                        {cleanSize && (
                          <span className="ml-1 inline-block px-1 py-0.2 rounded font-mono text-[9.5px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 align-middle leading-tight">
                            {cleanSize}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpen(group.sku)}
                        className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate text-left cursor-pointer"
                        title={group.sku}
                      >
                        {group.sku}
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
                          className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                            positiveStock > 0
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 active:scale-95 cursor-pointer'
                              : 'text-slate-300 dark:text-slate-700 opacity-35 cursor-not-allowed'
                          }`}
                        >
                          <ShoppingCart className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </td>
              );

              return (
                <tbody
                  key={`m-${group.sku}`}
                  className="border-b-2 border-slate-200/90 dark:border-slate-700/80"
                >
                  {group.comparisonBlocks.map((block) => {
                    const style = COMPARISON_BLOCK_STYLES[block.color] || COMPARISON_BLOCK_STYLES.blue;
                    const isFisikOnlyBlock = block.channelsText === 'Fisik Saja' && block.dp === 0;

                    return block.rows.map((row, idx) => {
                      const isFirstInSku = emittedRows === 0;
                      emittedRows++;

                      return (
                        <tr
                          key={`mb-${row.id}`}
                          className={`border-b last:border-b-0 ${style.mobileRowBorder}`}
                        >
                          {isFirstInSku && renderProductCell(totalSkuRows)}

                          {idx === 0 && (
                            <td
                              rowSpan={block.rows.length}
                              className={`py-2 px-1 align-middle text-center font-mono tabular-nums text-[12px] font-black ${style.dpCellMobile}`}
                              title={`${block.label} (${block.channelsText})`}
                            >
                              {isFisikOnlyBlock ? '—' : block.dp.toLocaleString('id-ID')}
                            </td>
                          )}

                          <td className="py-2 px-1 align-middle text-center font-mono tabular-nums border-r border-slate-200/80 dark:border-slate-800">
                            <QtyCell v={row.qty} isBold />
                          </td>

                          <td className="py-1.5 pl-1.5 pr-2 align-middle">
                            <div className="space-y-1">
                              <div>
                                <AreaBadge area={row.area} compact />
                              </div>
                              {row.locations.length === 0 ? (
                                <span className="text-[10px] text-slate-300 dark:text-slate-600">-</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {row.locations.map((loc) => (
                                    <button
                                      key={loc.lokasi}
                                      type="button"
                                      onClick={() => onLoc(loc.lokasi)}
                                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold border active:scale-95 cursor-pointer leading-none ${style.locBtn}`}
                                    >
                                      <span>{loc.lokasi}</span>
                                      <span className={`font-extrabold ${style.locQty}`}>
                                        ({loc.qty})
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              );
            })}
          </table>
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
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black font-mono shrink-0 ${style.cardDpBadge}`}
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
};

export default InventoryList;
