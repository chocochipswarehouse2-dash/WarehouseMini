import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, CheckSquare, Package, Settings2, Square, X } from 'lucide-react';
import type { PutawayTask } from '../../types';
import { BubbleDragHandle, DraggableFloatingBubble } from '../common/DraggableFloatingBubble';
import {
  getDefaultWarehouseIdForZone,
  resolveZoneRackUnits,
  resolveZoneStorageType,
  type ComputedRackSlot,
  type RackCapacityConfig,
  type RackStatusLevel,
  type RackUnitConfig,
  type RackZoneRule,
} from '../../services/rackCapacityService';

export interface RackVisualElevationViewProps {
  config: RackCapacityConfig;
  filteredSlots: ComputedRackSlot[];
  allSlots: ComputedRackSlot[];
  slotByLokasi: Map<string, ComputedRackSlot>;
  selectedBuildingId: string;
  canMultiSelectRacks: boolean;
  isMultiSelectMode: boolean;
  selectedMultiLocs: Set<string>;
  activePutawayBySource: Map<string, PutawayTask>;
  reservedDestQtyMap: Map<string, number>;
  canManageCapacityConfig: boolean;
  onSelectRack: (lokasi: string) => void;
  onToggleMultiRack: (lokasi: string, shiftKey?: boolean) => void;
  onOpenRackUnitsSetup?: (zoneId: string) => void;
}

type DensityFilterMode = 'ALL' | 'DENSE' | 'LOOSE' | 'EMPTY';
type FoldColorMode = 'PRODUCT' | 'STATUS';

interface GarmentSwatchInfo {
  hex: string;
  colorLabel: string;
}

interface VisualTone {
  label: string;
  tierBorder: string;
  text: string;
  barBg: string;
  koliBarBg: string;
  statusLayerHex: [string, string];
  badgeCls: string;
}

function getVisualTone(status: RackStatusLevel): VisualTone {
  switch (status) {
    case 'OVERLOAD':
      return {
        label: 'Overload',
        tierBorder: 'border-rose-500/80 dark:border-rose-500/75',
        text: 'text-rose-600 dark:text-rose-400',
        barBg: 'bg-rose-500',
        koliBarBg: 'bg-rose-500',
        statusLayerHex: ['#ef4444', '#f87171'],
        badgeCls:
          'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      };
    case 'FULL':
    case 'WARNING':
      return {
        label: status === 'FULL' ? 'Penuh' : 'Hampir Penuh',
        tierBorder: 'border-amber-400/70 dark:border-amber-500/60',
        text: 'text-amber-600 dark:text-amber-400',
        barBg: 'bg-amber-500',
        koliBarBg: 'bg-amber-500',
        statusLayerHex: ['#f59e0b', '#fbbf24'],
        badgeCls:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      };
    case 'SAFE':
      return {
        label: 'Tersedia',
        tierBorder: 'border-slate-200/90 dark:border-slate-800',
        text: 'text-emerald-600 dark:text-emerald-400',
        barBg: 'bg-emerald-500',
        koliBarBg: 'bg-indigo-500',
        statusLayerHex: ['#10b981', '#34d399'],
        badgeCls:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      };
    case 'EMPTY':
    default:
      return {
        label: 'Kosong',
        tierBorder: 'border-slate-200/90 dark:border-slate-800',
        text: 'text-slate-400 dark:text-slate-500',
        barBg: 'bg-slate-300 dark:bg-slate-700',
        koliBarBg: 'bg-slate-300 dark:bg-slate-700',
        statusLayerHex: ['#cbd5e1', '#e2e8f0'],
        badgeCls:
          'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
  }
}

const FALLBACK_GARMENT_SWATCHES: GarmentSwatchInfo[] = [
  { hex: '#34343a', colorLabel: 'Hitam' },
  { hex: '#e6d6b8', colorLabel: 'Krem' },
  { hex: '#2d4a7a', colorLabel: 'Navy' },
  { hex: '#f08fb5', colorLabel: 'Pink' },
  { hex: '#8fb391', colorLabel: 'Sage' },
  { hex: '#8d6d58', colorLabel: 'Mocca' },
  { hex: '#8f2e45', colorLabel: 'Maroon' },
  { hex: '#9aa0a8', colorLabel: 'Abu' },
  { hex: '#a99bd0', colorLabel: 'Lavender' },
  { hex: '#4f86c6', colorLabel: 'Biru' },
  { hex: '#f0a58a', colorLabel: 'Peach' },
  { hex: '#e0a93b', colorLabel: 'Emas' },
];

const GARMENT_COLOR_RULES: Array<{ pattern: RegExp; hex: string; colorLabel: string }> = [
  { pattern: /\b(broken\s*white|off\s*white|ivory|bw)\b/i, hex: '#f0ece2', colorLabel: 'Ivory' },
  { pattern: /\b(dusty\s*pink|blush|rose|mauve)\b/i, hex: '#dba5b0', colorLabel: 'Dusty Pink' },
  { pattern: /\b(dark\s*grey|charcoal|abu\s*tua)\b/i, hex: '#545961', colorLabel: 'Charcoal' },
  { pattern: /\b(sky|baby\s*blue|ice\s*blue|biru\s*muda)\b/i, hex: '#8fb3d4', colorLabel: 'Sky Blue' },
  { pattern: /\b(hitam|black|blk|jet)\b/i, hex: '#34343a', colorLabel: 'Hitam' },
  { pattern: /\b(putih|white|wht)\b/i, hex: '#f4f2ec', colorLabel: 'Putih' },
  { pattern: /\b(krem|cream|crm|beige|oat|ecru|vanilla)\b/i, hex: '#e6d6b8', colorLabel: 'Krem' },
  { pattern: /\b(navy|nvy|dongker|midnight)\b/i, hex: '#2d4a7a', colorLabel: 'Navy' },
  { pattern: /\b(denim|jeans|indigo)\b/i, hex: '#517194', colorLabel: 'Denim' },
  { pattern: /\b(biru|blue|cobalt|royal)\b/i, hex: '#4f86c6', colorLabel: 'Biru' },
  { pattern: /\b(pink|fuchsia|magenta)\b/i, hex: '#f08fb5', colorLabel: 'Pink' },
  { pattern: /\b(peach|coral|salmon|apricot)\b/i, hex: '#f0a58a', colorLabel: 'Peach' },
  { pattern: /\b(maroon|marun|mro|burgundy|wine|plum)\b/i, hex: '#8f2e45', colorLabel: 'Maroon' },
  { pattern: /\b(terracotta|brick|bata|rust)\b/i, hex: '#b5634d', colorLabel: 'Terracotta' },
  { pattern: /\b(merah|red|crimson|cherry)\b/i, hex: '#b8404a', colorLabel: 'Merah' },
  { pattern: /\b(sage|sge|mint|pistachio)\b/i, hex: '#8fb391', colorLabel: 'Sage' },
  { pattern: /\b(olive|olv|army|moss)\b/i, hex: '#637052', colorLabel: 'Olive' },
  { pattern: /\b(emerald|tosca|teal|hijau|green)\b/i, hex: '#2f6f5e', colorLabel: 'Emerald' },
  { pattern: /\b(mocca|mocha|moc|milo|taupe|latte)\b/i, hex: '#8d6d58', colorLabel: 'Mocca' },
  { pattern: /\b(coklat|cokelat|brown|choco|espresso|mahogany)\b/i, hex: '#6b4c3b', colorLabel: 'Coklat' },
  { pattern: /\b(khaki|camel|sand|tan|caramel)\b/i, hex: '#bda47e', colorLabel: 'Khaki' },
  { pattern: /\b(mustard|kuning|yellow|gold|emas|amber|lemon)\b/i, hex: '#e0a93b', colorLabel: 'Mustard' },
  { pattern: /\b(lilac|lavender|ungu|purple|violet)\b/i, hex: '#a99bd0', colorLabel: 'Lavender' },
  { pattern: /\b(abu|grey|gray|silver|ash)\b/i, hex: '#9aa0a8', colorLabel: 'Abu' },
];

function extractGarmentColor(namaProduk: string, sku: string): GarmentSwatchInfo {
  const text = `${namaProduk || ''} ${sku || ''}`.trim();
  for (let i = 0; i < GARMENT_COLOR_RULES.length; i++) {
    const rule = GARMENT_COLOR_RULES[i];
    if (rule.pattern.test(text)) {
      return { hex: rule.hex, colorLabel: rule.colorLabel };
    }
  }
  const key = (sku || namaProduk || 'SKU').toUpperCase();
  let hash = 0;
  for (let i = 0; i < Math.min(key.length, 10); i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_GARMENT_SWATCHES[hash % FALLBACK_GARMENT_SWATCHES.length];
}

interface BayFoldData {
  layers: GarmentSwatchInfo[];
}

function buildBayFoldData(
  slot: ComputedRackSlot | undefined,
  columns: 3 | 4,
  defaultMaxCap: number
): BayFoldData[] {
  const qty = slot?.currentQty || 0;
  const maxCap = slot?.maxCapacity || defaultMaxCap || 75;
  const filledBayCountFloat = maxCap > 0 ? Math.min(1.15, qty / maxCap) * columns : 0;

  const items = slot?.items || [];
  let weightedPool: GarmentSwatchInfo[] = [];
  if (items.length > 0) {
    const sorted = [...items].sort((a, b) => b.qty - a.qty).slice(0, 10);
    const totalPickedQty = sorted.reduce((acc, it) => acc + Math.max(1, it.qty), 0);
    for (let i = 0; i < sorted.length; i++) {
      const swatch = extractGarmentColor(sorted[i].nama_produk, sorted[i].sku);
      const weight = Math.max(1, Math.round((Math.max(1, sorted[i].qty) / totalPickedQty) * 14));
      for (let w = 0; w < weight; w++) weightedPool.push(swatch);
    }
  }
  if (weightedPool.length === 0) {
    weightedPool = [FALLBACK_GARMENT_SWATCHES[0]];
  }

  let poolCursor = 0;
  const bays: BayFoldData[] = [];
  for (let colIdx = 0; colIdx < columns; colIdx++) {
    const bayFill = Math.max(0, Math.min(1, filledBayCountFloat - colIdx));
    const stackCount = bayFill <= 0 ? 0 : Math.max(1, Math.min(7, Math.ceil(bayFill * 7)));
    const layers: GarmentSwatchInfo[] = [];
    for (let l = 0; l < stackCount; l++) {
      layers.push(weightedPool[poolCursor % weightedPool.length]);
      poolCursor++;
    }
    bays.push({ layers });
  }
  return bays;
}

function getBoxLayers(slot: ComputedRackSlot): GarmentSwatchInfo[] {
  if (slot.currentQty <= 0) return [];
  const pct = slot.isUnlimitedCapacity ? (slot.currentQty > 0 ? 75 : 0) : slot.fillPercent;
  const count = Math.max(1, Math.min(4, Math.ceil((Math.min(100, pct) / 100) * 4)));
  const items = slot.items || [];
  if (items.length === 0) return Array.from({ length: count }, () => FALLBACK_GARMENT_SWATCHES[0]);
  const sorted = [...items].sort((a, b) => b.qty - a.qty).slice(0, 6);
  const out: GarmentSwatchInfo[] = [];
  for (let i = 0; i < count; i++) {
    const it = sorted[i % sorted.length];
    out.push(extractGarmentColor(it.nama_produk, it.sku));
  }
  return out;
}

function matchesDensityFilter(slot: ComputedRackSlot | undefined, mode: DensityFilterMode): boolean {
  if (mode === 'ALL') return true;
  if (!slot) return mode === 'EMPTY' || mode === 'LOOSE';
  if (mode === 'DENSE') return !slot.isUnlimitedCapacity && slot.fillPercent >= 75;
  if (mode === 'LOOSE') return slot.currentQty > 0 && (slot.isUnlimitedCapacity || slot.fillPercent < 50);
  if (mode === 'EMPTY') return slot.currentQty === 0;
  return true;
}

/**
 * 3D glossy folded garment cubby inspired by the warehouse reference, supporting both
 * actual product garment colors and semantic capacity status colors.
 */
const ShelfCubbyFoldStack: React.FC<{
  layers: GarmentSwatchInfo[];
  tone: VisualTone;
  foldColorMode: FoldColorMode;
  isCubbySelected: boolean;
  title: string;
  onClick: (e: React.MouseEvent) => void;
}> = ({ layers, tone, foldColorMode, isCubbySelected, title, onClick }) => {
  const hasLayers = layers.length > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`h-[54px] w-full rounded-[7px] p-[4px] flex flex-col-reverse justify-start gap-[1.5px] transition-all duration-150 cursor-pointer text-left relative ${
        hasLayers
          ? 'bg-white dark:bg-[#1b2336] shadow-[inset_0_1.5px_4px_rgba(0,0,0,0.12),inset_0_-2.5px_0_#dde3f0] dark:shadow-[inset_0_1.5px_4px_rgba(0,0,0,0.35),inset_0_-2.5px_0_#4a3f33] hover:-translate-y-[1.5px]'
          : 'bg-transparent border-[1.5px] border-dashed border-slate-200/90 dark:border-slate-700/70 hover:border-indigo-400/70'
      } ${isCubbySelected ? 'ring-2 ring-indigo-500 dark:ring-indigo-400' : ''}`}
    >
      {hasLayers &&
        layers.map((swatch, idx) => {
          const foldHex =
            foldColorMode === 'PRODUCT' ? swatch.hex : tone.statusLayerHex[idx % 2];
          const staggerCls =
            idx % 3 === 1 ? 'ml-[2px]' : idx % 3 === 2 ? 'mr-[1.5px]' : '';
          return (
            <span
              key={idx}
              className={`block h-[5px] rounded-[2.5px] relative transition-all duration-300 ${staggerCls}`}
              style={{
                backgroundColor: foldHex,
                backgroundImage:
                  'linear-gradient(180deg, rgba(255,255,255,0.30), rgba(255,255,255,0) 55%, rgba(0,0,0,0.20))',
                boxShadow: '0 0.75px 0 rgba(0,0,0,0.22)',
              }}
            >
              <span className="pointer-events-none absolute right-[4px] top-[1px] bottom-[1px] w-[1.5px] rounded-full bg-white/35" />
            </span>
          );
        })}
    </button>
  );
};

function getKoliCardLabel(slot: ComputedRackSlot): string {
  const areaUp = (slot.area || '').trim().toUpperCase();
  const locUp = (slot.lokasi || '').trim().toUpperCase();
  if (areaUp === 'TRANSIT') return `Transit ${slot.lokasi}`;
  if (locUp.startsWith('KOLI')) return slot.lokasi;
  return `Koli ${slot.lokasi}`;
}

export const RackVisualElevationView: React.FC<RackVisualElevationViewProps> = ({
  config,
  filteredSlots,
  slotByLokasi,
  selectedBuildingId,
  canMultiSelectRacks,
  isMultiSelectMode,
  selectedMultiLocs,
  activePutawayBySource,
  reservedDestQtyMap,
  canManageCapacityConfig,
  onSelectRack,
  onToggleMultiRack,
  onOpenRackUnitsSetup,
}) => {
  const [foldColorMode, setFoldColorMode] = useState<FoldColorMode>('PRODUCT');
  const [densityFilter, setDensityFilter] = useState<DensityFilterMode>('ALL');
  const [quickInspect, setQuickInspect] = useState<{
    lokasi: string;
    bayIndex: number | null;
  } | null>(null);

  useEffect(() => {
    if (!quickInspect) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickInspect(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [quickInspect]);

  const filteredLocSet = useMemo(
    () => new Set(filteredSlots.map((s) => s.lokasi.toUpperCase())),
    [filteredSlots]
  );

  // Build RACK zone sections with unit elevation cards (3/4 sekat + 4 tiers + overhead Koli)
  const rackZoneSections = useMemo(() => {
    const sections: Array<{
      zone: RackZoneRule;
      units: Array<{
        unit: RackUnitConfig;
        tiers: Array<{
          loc: string;
          slot?: ComputedRackSlot;
          bayData: BayFoldData[];
        }>;
        overheadKoli: Array<{ loc: string; slot?: ComputedRackSlot }>;
        totalQty: number;
        totalMax: number;
        fillPercent: number;
        overheadQty: number;
      }>;
    }> = [];

    for (const zone of config.zones || []) {
      if (resolveZoneStorageType(zone) !== 'RACK') continue;
      if (selectedBuildingId !== 'ALL') {
        const zWh = zone.warehouseId || getDefaultWarehouseIdForZone(zone);
        if (zWh !== selectedBuildingId) continue;
      }

      const resolvedUnits = resolveZoneRackUnits(zone, config);
      const visibleUnits: (typeof sections)[number]['units'] = [];

      for (const u of resolvedUnits) {
        const hasVisibleTier = u.tierLocations.some((l) => filteredLocSet.has(l.toUpperCase()));
        const hasVisibleOverhead = u.overheadKoliLocations.some((l) =>
          filteredLocSet.has(l.toUpperCase())
        );
        if (!hasVisibleTier && !hasVisibleOverhead) continue;

        let totalQty = 0;
        let totalMax = 0;
        const tiers = u.tierLocations.map((loc) => {
          const slot = slotByLokasi.get(loc.toUpperCase()) || slotByLokasi.get(loc);
          if (slot) {
            totalQty += slot.currentQty;
            totalMax += slot.maxCapacity;
          }
          const bayData = buildBayFoldData(slot, u.columns, zone.defaultMaxCapacity || 75);
          return { loc, slot, bayData };
        });

        let overheadQty = 0;
        const overheadKoli = u.overheadKoliLocations.map((loc) => {
          const slot = slotByLokasi.get(loc.toUpperCase()) || slotByLokasi.get(loc);
          if (slot) overheadQty += slot.currentQty;
          return { loc, slot };
        });

        visibleUnits.push({
          unit: u,
          tiers,
          overheadKoli,
          totalQty,
          totalMax,
          fillPercent: totalMax > 0 ? Math.round((totalQty / totalMax) * 100) : 0,
          overheadQty,
        });
      }

      if (visibleUnits.length > 0) {
        sections.push({ zone, units: visibleUnits });
      }
    }

    return sections;
  }, [config, filteredLocSet, selectedBuildingId, slotByLokasi]);

  // Build standalone KOLI_BOX groups (Kolian R/V/Z/KF/KG, Perbaikan CC/PMK/DF/SORTIR, Transit X)
  const koliBoxGroups = useMemo(() => {
    const groupsMap = new Map<
      string,
      {
        zoneId: string;
        zoneName: string;
        area: string;
        entries: Array<{ slot: ComputedRackSlot; layers: GarmentSwatchInfo[] }>;
      }
    >();

    for (const slot of filteredSlots) {
      const storage = slot.storageType || resolveZoneStorageType(slot.area);
      if (storage !== 'KOLI_BOX') continue;
      const gKey = slot.zoneId || `${slot.area}__${slot.zoneName}`;
      let grp = groupsMap.get(gKey);
      if (!grp) {
        grp = {
          zoneId: slot.zoneId,
          zoneName: slot.zoneName || slot.area,
          area: slot.area,
          entries: [],
        };
        groupsMap.set(gKey, grp);
      }
      grp.entries.push({ slot, layers: getBoxLayers(slot) });
    }

    return Array.from(groupsMap.values());
  }, [filteredSlots]);

  // Precompute Quick Inspect popover data cleanly without inline sorting during render
  const quickInspectData = useMemo(() => {
    if (!quickInspect) return null;
    const upperLoc = quickInspect.lokasi.toUpperCase();
    const slot = slotByLokasi.get(upperLoc) || slotByLokasi.get(quickInspect.lokasi);
    const sortedItems = slot
      ? [...slot.items]
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 12)
          .map((it) => ({
            ...it,
            swatch: extractGarmentColor(it.nama_produk, it.sku),
          }))
      : [];
    return {
      lokasi: upperLoc,
      bayIndex: quickInspect.bayIndex,
      slot,
      sortedItems,
    };
  }, [quickInspect, slotByLokasi]);

  const handleInteraction = (
    e: React.MouseEvent,
    lokasi: string,
    bayIndex: number | null = null
  ) => {
    const upperLoc = lokasi.toUpperCase();
    if (canMultiSelectRacks && (isMultiSelectMode || e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault();
      onToggleMultiRack(upperLoc, e.shiftKey);
      return;
    }
    setQuickInspect({ lokasi: upperLoc, bayIndex });
  };

  if (rackZoneSections.length === 0 && koliBoxGroups.length === 0) {
    return (
      <div className="py-12 text-center bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl text-xs text-slate-500">
        Tidak ada rak bertingkat atau Koli yang sesuai filter saat ini.
      </div>
    );
  }

  return (
    <div className="space-y-5 relative">
      {/* Top Spatial Density Filter & Color Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="bg-white dark:bg-[#131d31] p-0.5 rounded-xl border border-slate-200/90 dark:border-slate-700 inline-flex flex-wrap items-center gap-0.5 text-[11px] font-bold shadow-2xs">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'DENSE', label: '≥ 75% Padat' },
                { id: 'LOOSE', label: '< 50% Longgar' },
                { id: 'EMPTY', label: 'Kosong' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDensityFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  densityFilter === opt.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
            Klik sekat/rak untuk pratinjau SKU &amp; warna
          </span>
        </div>

        <div className="bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-200/80 dark:border-slate-700 inline-flex items-center text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setFoldColorMode('PRODUCT')}
            className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              foldColorMode === 'PRODUCT'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Warna Produk
          </button>
          <button
            type="button"
            onClick={() => setFoldColorMode('STATUS')}
            className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              foldColorMode === 'STATUS'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Warna Status
          </button>
        </div>
      </div>

      {/* 1. VISUAL RACK ELEVATION SECTIONS (Rak Bertingkat + Koli Atas) */}
      {rackZoneSections.map(({ zone, units }) => (
        <section key={zone.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-[200px]">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
                {zone.zoneName}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                {zone.category} · {units.length} Unit
              </span>
            </div>
            {canManageCapacityConfig && onOpenRackUnitsSetup && (
              <button
                type="button"
                onClick={() => onOpenRackUnitsSetup(zone.id)}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Settings2 className="w-3.5 h-3.5 shrink-0" />
                <span>Atur Sekat &amp; Koli Atas</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 min-[2150px]:grid-cols-5 gap-3">
            {units.map(({ unit, tiers, overheadKoli, totalQty, totalMax, fillPercent, overheadQty }) => {
              const unitStatus: RackStatusLevel =
                fillPercent > 100
                  ? 'OVERLOAD'
                  : fillPercent >= 90
                    ? 'FULL'
                    : fillPercent >= 75
                      ? 'WARNING'
                      : totalQty > 0
                        ? 'SAFE'
                        : 'EMPTY';
              const unitTone = getVisualTone(unitStatus);
              const firstTier = unit.tierLocations[0] || '';
              const lastTier = unit.tierLocations[unit.tierLocations.length - 1] || '';

              return (
                <div
                  key={unit.id}
                  className="bg-white dark:bg-[#131d31] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-2.5 sm:p-3 space-y-2 shadow-2xs min-w-0"
                >
                  {/* Unit Header */}
                  <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 min-w-0">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[12.5px] font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                        Unit {unit.unitIndex}
                      </span>
                      {firstTier && lastTier && (
                        <span className="text-[10px] font-medium text-slate-400 font-mono truncate">
                          ({firstTier}–{lastTier})
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[9.5px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700 whitespace-nowrap shrink-0">
                        {unit.columns} Sekat
                      </span>
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[10.5px] tabular-nums shrink-0">
                      <span className="text-slate-500 dark:text-slate-400 font-semibold">
                        {totalQty}/{totalMax}
                      </span>
                      <span className={`font-black ${unitTone.text}`}>{fillPercent}%</span>
                    </div>
                  </div>

                  {/* Overhead Koli Row (Rested Directly Above Rack) */}
                  {overheadKoli.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-[2.5px] border-[1.5px] border-current inline-block shrink-0" />
                          <span>Koli Atas</span>
                        </span>
                        {overheadQty > 0 && (
                          <span className="font-mono text-[9.5px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                            {overheadQty} pcs
                          </span>
                        )}
                      </div>

                      <div
                        className={`grid gap-1 ${
                          unit.columns === 3 ? 'grid-cols-3' : 'grid-cols-4'
                        }`}
                      >
                        {overheadKoli.map(({ loc, slot }) => {
                          const upperLoc = loc.toUpperCase();
                          const isSelected = selectedMultiLocs.has(upperLoc);
                          const isInspecting = quickInspect?.lokasi === upperLoc;
                          const isDenseMatch = matchesDensityFilter(slot, densityFilter);
                          const activeTask = activePutawayBySource.get(upperLoc);
                          const status: RackStatusLevel = slot?.status || 'EMPTY';
                          const tone = getVisualTone(status);
                          const qty = slot?.currentQty || 0;
                          const maxCap = slot?.maxCapacity || 50;
                          const pct = slot?.fillPercent || 0;

                          return (
                            <button
                              key={loc}
                              type="button"
                              onClick={(e) => handleInteraction(e, upperLoc, null)}
                              className={`rounded-lg border px-1.5 py-1 text-left transition-all cursor-pointer flex flex-col gap-0.5 min-w-0 bg-[#f6f8fd] dark:bg-[#131a2c] ${
                                isSelected || isInspecting
                                  ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                                  : 'border-slate-200/90 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500'
                              } ${isDenseMatch ? '' : 'opacity-25'}`}
                              title={`Koli ${upperLoc}: ${qty}/${maxCap} pcs (${pct}%)`}
                            >
                              <div className="flex items-center justify-between gap-0.5 font-mono text-[9px] leading-tight min-w-0">
                                <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {upperLoc}
                                </span>
                                <span className="inline-flex items-center gap-0.5 shrink-0">
                                  {activeTask && (
                                    <span
                                      className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse"
                                      title={`Putaway aktif: ${activeTask.invoice_putaway}`}
                                    />
                                  )}
                                  <span className="text-slate-400 dark:text-slate-400 font-semibold tabular-nums text-[8.5px]">
                                    {pct}%
                                  </span>
                                </span>
                              </div>

                              <div className="h-[3px] w-full rounded-full bg-slate-200/90 dark:bg-slate-700/80 overflow-hidden">
                                <div
                                  className={`h-full rounded-full origin-left transition-transform duration-300 ${tone.koliBarBg}`}
                                  style={{
                                    transform: `scaleX(${Math.min(1, Math.max(0, pct / 100))})`,
                                  }}
                                />
                              </div>

                              <div className="text-right font-mono text-[8.5px] text-slate-400 tabular-nums leading-none">
                                {qty}/{maxCap}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Indigo-Tinted Architectural Rack Enclosure */}
                  <div className="border-[1.5px] border-indigo-500/25 dark:border-indigo-400/25 rounded-[14px] p-1.5 space-y-1.5 bg-slate-50/40 dark:bg-[#0d1424]/70">
                    {tiers.map(({ loc, slot, bayData }) => {
                      const upperLoc = loc.toUpperCase();
                      const isSelected = selectedMultiLocs.has(upperLoc);
                      const isTierInspecting = quickInspect?.lokasi === upperLoc;
                      const isFilteredMatch =
                        filteredLocSet.has(upperLoc) && matchesDensityFilter(slot, densityFilter);
                      const status: RackStatusLevel = slot?.status || 'EMPTY';
                      const tone = getVisualTone(status);
                      const qty = slot?.currentQty || 0;
                      const maxCap = slot?.maxCapacity || zone.defaultMaxCapacity || 75;
                      const pct = slot?.fillPercent || 0;
                      const reservedIncoming = reservedDestQtyMap.get(upperLoc) || 0;

                      return (
                        <div
                          key={loc}
                          className={`bg-[#f6f8fd] dark:bg-[#131a2c] border rounded-[10px] p-2 pb-1.5 space-y-1.5 transition-all duration-200 group/tier ${
                            isSelected
                              ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                              : isTierInspecting
                                ? 'border-indigo-400 dark:border-indigo-500'
                                : tone.tierBorder
                          } ${isFilteredMatch ? '' : 'opacity-20'}`}
                        >
                          {/* Tier Header Row */}
                          <button
                            type="button"
                            onClick={(e) => handleInteraction(e, upperLoc, null)}
                            className="w-full flex items-center justify-between gap-1.5 min-w-0 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-1 min-w-0">
                              {canMultiSelectRacks && (
                                <span
                                  className={`shrink-0 transition-opacity ${
                                    isMultiSelectMode || isSelected
                                      ? 'opacity-100'
                                      : 'opacity-0 group-hover/tier:opacity-100'
                                  }`}
                                >
                                  {isSelected ? (
                                    <CheckSquare className="w-3 h-3 text-indigo-600 dark:text-amber-400" />
                                  ) : (
                                    <Square className="w-3 h-3 text-slate-400" />
                                  )}
                                </span>
                              )}
                              <span className="font-mono text-[11.5px] font-bold text-slate-900 dark:text-white tracking-tight truncate">
                                {upperLoc}
                              </span>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {slot?.skuCount || 0} SKU
                              </span>
                              {reservedIncoming > 0 && (
                                <span className="px-1 py-0 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono text-[8.5px] font-bold whitespace-nowrap">
                                  +{reservedIncoming} Putaway
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] tabular-nums">
                              <span className="text-slate-500 dark:text-slate-400">
                                {qty}/{maxCap}
                              </span>
                              <span className={`font-black ${tone.text}`}>
                                {status === 'OVERLOAD' ? 'OVER' : `${pct}%`}
                              </span>
                            </div>
                          </button>

                          {/* 3 or 4 Spacious Recessed Folded-Garment Cubbies */}
                          <div
                            className={`grid gap-1 ${
                              unit.columns === 3 ? 'grid-cols-3' : 'grid-cols-4'
                            }`}
                          >
                            {bayData.map((bay, colIdx) => (
                              <ShelfCubbyFoldStack
                                key={colIdx}
                                layers={bay.layers}
                                tone={tone}
                                foldColorMode={foldColorMode}
                                isCubbySelected={
                                  isTierInspecting && quickInspect?.bayIndex === colIdx
                                }
                                title={`${upperLoc} · Sekat ${colIdx + 1} (${qty}/${maxCap} pcs)`}
                                onClick={(e) => handleInteraction(e, upperLoc, colIdx)}
                              />
                            ))}
                          </div>

                          {/* Sleek Bottom Tier Progress Bar */}
                          <div className="h-[3px] w-full bg-slate-200/80 dark:bg-slate-700/80 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full origin-left transition-transform duration-300 ${tone.barBg}`}
                              style={{
                                transform: `scaleX(${Math.min(1, Math.max(0, pct / 100))})`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {/* 2. KOLI / BOX CONTAINERS (Kolian R/V/Z/KF/KG, Perbaikan CC/PMK/DF/SORTIR, Transit X) */}
      {koliBoxGroups.length > 0 && (
        <section className="space-y-4">
          {koliBoxGroups.map((grp) => (
            <div key={grp.zoneId} className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 px-0.5">
                <Package className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {grp.zoneName}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                  Wadah Koli / Box · {grp.entries.length} lokasi
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8 gap-2.5">
                {grp.entries.map(({ slot, layers }) => {
                  const upperLoc = slot.lokasi.toUpperCase();
                  const isSelected = selectedMultiLocs.has(upperLoc);
                  const isInspecting = quickInspect?.lokasi === upperLoc;
                  const isDenseMatch = matchesDensityFilter(slot, densityFilter);
                  const tone = getVisualTone(slot.status);
                  const activeTask = activePutawayBySource.get(upperLoc);
                  const cardTitle = getKoliCardLabel(slot);
                  const clampedPct = slot.isUnlimitedCapacity
                    ? slot.currentQty > 0
                      ? 100
                      : 0
                    : Math.min(100, Math.max(0, slot.fillPercent));

                  return (
                    <button
                      key={slot.lokasi}
                      type="button"
                      onClick={(e) => handleInteraction(e, upperLoc, null)}
                      className={`rounded-2xl border bg-white dark:bg-[#131d31] p-2.5 text-left transition-all duration-150 hover:border-indigo-400 dark:hover:border-indigo-500 cursor-pointer flex flex-col justify-between gap-2 relative overflow-hidden ${
                        isSelected || isInspecting
                          ? 'ring-2 ring-indigo-600 dark:ring-indigo-400 border-indigo-600 dark:border-indigo-400'
                          : tone.tierBorder
                      } ${isDenseMatch ? '' : 'opacity-20'}`}
                    >
                      {/* Subtle Kraft Box Tape Accent */}
                      <div className="w-8 h-[3px] rounded-b-full bg-[#c8a87c]/80 dark:bg-[#7c5e3f] mx-auto -mt-2.5" />

                      <div className="flex items-start justify-between gap-1.5 min-w-0 w-full">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 min-w-0">
                            <Package className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="font-mono font-black text-xs text-slate-900 dark:text-white truncate">
                              {cardTitle}
                            </span>
                            {activeTask && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse shrink-0"
                                title={`Putaway aktif: ${activeTask.invoice_putaway}`}
                              />
                            )}
                          </div>
                          <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                            {slot.category}
                          </div>
                        </div>
                        <span className={`font-mono text-[11px] font-black tabular-nums shrink-0 ${tone.text}`}>
                          {slot.isUnlimitedCapacity ? '∞' : `${slot.fillPercent}%`}
                        </span>
                      </div>

                      {/* Mini Recessed Carton Cubby Preview */}
                      <div
                        className={`h-[44px] w-full rounded-lg p-[4px] flex flex-col-reverse justify-start gap-[2px] ${
                          layers.length > 0
                            ? 'bg-[#f6f8fd] dark:bg-[#1b2336] shadow-[inset_0_2px_5px_rgba(0,0,0,0.10),inset_0_-2px_0_#dde3f0] dark:shadow-[inset_0_2px_5px_rgba(0,0,0,0.35),inset_0_-2px_0_#4a3f33]'
                            : 'border-[1.5px] border-dashed border-slate-200 dark:border-slate-700/70'
                        }`}
                      >
                        {layers.map((swatch, idx) => {
                          const foldHex =
                            foldColorMode === 'PRODUCT'
                              ? swatch.hex
                              : tone.statusLayerHex[idx % 2];
                          return (
                            <span
                              key={idx}
                              className={`block h-[6px] rounded-[2.5px] relative ${
                                idx % 2 === 1 ? 'ml-[2px]' : ''
                              }`}
                              style={{
                                backgroundColor: foldHex,
                                backgroundImage:
                                  'linear-gradient(180deg, rgba(255,255,255,0.30), rgba(255,255,255,0) 55%, rgba(0,0,0,0.20))',
                                boxShadow: '0 1px 0 rgba(0,0,0,0.20)',
                              }}
                            >
                              <span className="pointer-events-none absolute right-[4px] top-[1px] bottom-[1px] w-[2px] rounded-full bg-white/35" />
                            </span>
                          );
                        })}
                      </div>

                      <div className="space-y-1 w-full">
                        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full origin-left transition-transform duration-300 ${tone.barBg}`}
                            style={{ transform: `scaleX(${clampedPct / 100})` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {slot.currentQty}/{slot.isUnlimitedCapacity ? '∞' : slot.maxCapacity}
                          </span>
                          <span className="text-slate-400">
                            {slot.skuCount > 0 ? `${slot.skuCount} SKU` : 'Kosong'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 3. FLOATING QUICK INSPECT POPOVER (Freely Draggable across Desktop & Mobile) */}
      {quickInspectData &&
        typeof document !== 'undefined' &&
        createPortal(
          <DraggableFloatingBubble
            storageKey="rack_visual_quick_inspect"
            defaultAnchor="bottom-right"
            defaultOffset={{ x: 20, y: 88 }}
            zIndexClass="z-[46]"
            margin={12}
            dragFromHandleOnly={true}
            className="w-[min(340px,calc(100vw-24px))]"
            ariaLabel="Pratinjau Sekat Rak"
          >
            <aside
              aria-label="Pratinjau Sekat Rak"
              className="w-full bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-2xl p-4 shadow-2xl space-y-3"
            >
              <div
                data-drag-handle="true"
                title="Geser popup sesuka hati (klik 2x untuk reset posisi)"
                className="flex flex-wrap items-start justify-between gap-2 min-w-0 cursor-grab active:cursor-grabbing select-none touch-none -mx-1 px-1 rounded-xl"
              >
                <div className="flex items-start gap-1.5 min-w-0 flex-1">
                  <BubbleDragHandle tone="light" className="mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h4 className="font-mono text-sm font-black text-slate-900 dark:text-white truncate">
                        {quickInspectData.slot &&
                        (quickInspectData.slot.storageType ||
                          resolveZoneStorageType(quickInspectData.slot.area)) === 'KOLI_BOX'
                          ? getKoliCardLabel(quickInspectData.slot)
                          : quickInspectData.lokasi}
                        {quickInspectData.bayIndex !== null
                          ? ` · Sekat ${quickInspectData.bayIndex + 1}`
                          : ''}
                      </h4>
                      {quickInspectData.slot && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${
                            getVisualTone(quickInspectData.slot.status).badgeCls
                          }`}
                        >
                          {getVisualTone(quickInspectData.slot.status).label}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {quickInspectData.slot
                        ? `${quickInspectData.slot.currentQty} / ${
                            quickInspectData.slot.isUnlimitedCapacity
                              ? '∞'
                              : quickInspectData.slot.maxCapacity
                          } pcs (${
                            quickInspectData.slot.isUnlimitedCapacity
                              ? 'Tanpa Batas'
                              : `${quickInspectData.slot.fillPercent}%`
                          })`
                        : 'Slot belum terisi (0 pcs)'}
                    </div>
                    {quickInspectData.bayIndex !== null && (
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Distribusi visual sekat · stok dicatat per rak {quickInspectData.lokasi}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setQuickInspect(null)}
                  aria-label="Tutup pratinjau"
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {quickInspectData.sortedItems.length > 0 ? (
                <div className="max-h-[200px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 pr-1">
                  {quickInspectData.sortedItems.map((it) => (
                    <div key={`${it.sku}_${it.size}`} className="py-1.5 flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-[4px] border border-black/15 dark:border-white/20 shrink-0"
                        style={{ backgroundColor: it.swatch.hex }}
                        title={it.swatch.colorLabel}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-white truncate">
                          {it.sku}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                          {it.nama_produk || it.swatch.colorLabel}
                          {it.size ? ` · ${it.size}` : ''}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-extrabold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                        {it.qty} pcs
                      </span>
                    </div>
                  ))}
                  {quickInspectData.slot && quickInspectData.slot.items.length > 12 && (
                    <div className="pt-1.5 text-[10px] text-slate-400 text-center">
                      +{quickInspectData.slot.items.length - 12} SKU lainnya di detail lengkap
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-3 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-500 dark:text-slate-400">
                  Lokasi kosong, siap untuk Putaway atau Isi dari Koli.
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const target = quickInspectData.lokasi;
                    setQuickInspect(null);
                    onSelectRack(target);
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap"
                >
                  <span>Buka Detail &amp; Aksi Rak</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>

                {canMultiSelectRacks && (
                  <button
                    type="button"
                    onClick={() => onToggleMultiRack(quickInspectData.lokasi, false)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {selectedMultiLocs.has(quickInspectData.lokasi) ? 'Batal Pilih' : 'Pilih'}
                  </button>
                )}
              </div>
            </aside>
          </DraggableFloatingBubble>,
          document.body
        )}
    </div>
  );
};
