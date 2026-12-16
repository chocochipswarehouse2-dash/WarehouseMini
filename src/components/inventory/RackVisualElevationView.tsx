import React, { useMemo, useState } from 'react';
import { CheckSquare, Package, Settings2, Square } from 'lucide-react';
import type { PutawayTask } from '../../types';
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

interface VisualTone {
  label: string;
  cardBorder: string;
  text: string;
  barBg: string;
  plankStatusHex: string;
  statusLayerHex: [string, string];
  koliBg: string;
}

function getVisualTone(status: RackStatusLevel): VisualTone {
  switch (status) {
    case 'OVERLOAD':
      return {
        label: 'Overload',
        cardBorder: 'border-rose-200 dark:border-rose-900/70',
        text: 'text-rose-600 dark:text-rose-400',
        barBg: 'bg-rose-500',
        plankStatusHex: '#e11d48',
        statusLayerHex: ['#e11d48', '#fb7185'],
        koliBg: 'bg-rose-50/60 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/70',
      };
    case 'FULL':
    case 'WARNING':
      return {
        label: status === 'FULL' ? 'Penuh' : 'Hampir Penuh',
        cardBorder: 'border-amber-200 dark:border-amber-900/70',
        text: 'text-amber-600 dark:text-amber-400',
        barBg: 'bg-amber-500',
        plankStatusHex: '#d97706',
        statusLayerHex: ['#f59e0b', '#fbbf24'],
        koliBg: 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/70',
      };
    case 'SAFE':
      return {
        label: 'Tersedia',
        cardBorder: 'border-emerald-200 dark:border-emerald-900/60',
        text: 'text-emerald-600 dark:text-emerald-400',
        barBg: 'bg-emerald-500',
        plankStatusHex: '#10b981',
        statusLayerHex: ['#10b981', '#34d399'],
        koliBg: 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60',
      };
    case 'EMPTY':
    default:
      return {
        label: 'Kosong',
        cardBorder: 'border-slate-200/90 dark:border-slate-800',
        text: 'text-slate-400 dark:text-slate-500',
        barBg: 'bg-slate-300 dark:bg-slate-700',
        plankStatusHex: 'transparent',
        statusLayerHex: ['#cbd5e1', '#e2e8f0'],
        koliBg: 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/70',
      };
  }
}

const FALLBACK_GARMENT_PALETTE = [
  '#2f2f34',
  '#e6d6b8',
  '#2c4572',
  '#dba5b0',
  '#9fb39e',
  '#8d6d58',
  '#7d2d3d',
  '#8e949e',
];

const GARMENT_COLOR_RULES: Array<{ pattern: RegExp; hex: string }> = [
  { pattern: /\b(broken\s*white|off\s*white|ivory|bw)\b/i, hex: '#f0ece2' },
  { pattern: /\b(dusty\s*pink|blush|rose|mauve)\b/i, hex: '#dba5b0' },
  { pattern: /\b(dark\s*grey|charcoal|abu\s*tua)\b/i, hex: '#545961' },
  { pattern: /\b(sky|baby\s*blue|ice\s*blue|biru\s*muda)\b/i, hex: '#8fb3d4' },
  { pattern: /\b(hitam|black|blk|jet)\b/i, hex: '#2f2f34' },
  { pattern: /\b(putih|white|wht)\b/i, hex: '#f5f3ed' },
  { pattern: /\b(krem|cream|crm|beige|oat|ecru|vanilla)\b/i, hex: '#e6d6b8' },
  { pattern: /\b(navy|nvy|dongker|midnight)\b/i, hex: '#2c4572' },
  { pattern: /\b(denim|jeans|indigo)\b/i, hex: '#517194' },
  { pattern: /\b(biru|blue|cobalt|royal)\b/i, hex: '#3e6aa8' },
  { pattern: /\b(pink|fuchsia|magenta)\b/i, hex: '#d87ea0' },
  { pattern: /\b(peach|coral|salmon|apricot)\b/i, hex: '#e29a85' },
  { pattern: /\b(maroon|marun|mro|burgundy|wine|plum)\b/i, hex: '#7d2d3d' },
  { pattern: /\b(terracotta|brick|bata|rust)\b/i, hex: '#b5634d' },
  { pattern: /\b(merah|red|crimson|cherry)\b/i, hex: '#b8404a' },
  { pattern: /\b(sage|sge|mint|pistachio)\b/i, hex: '#9fb39e' },
  { pattern: /\b(olive|olv|army|moss)\b/i, hex: '#637052' },
  { pattern: /\b(emerald|tosca|teal|hijau|green)\b/i, hex: '#2f6f5e' },
  { pattern: /\b(mocca|mocha|moc|milo|taupe|latte)\b/i, hex: '#8d6d58' },
  { pattern: /\b(coklat|cokelat|brown|choco|espresso|mahogany)\b/i, hex: '#6b4c3b' },
  { pattern: /\b(khaki|camel|sand|tan|caramel)\b/i, hex: '#bda47e' },
  { pattern: /\b(mustard|kuning|yellow|gold|amber|lemon)\b/i, hex: '#c99a3e' },
  { pattern: /\b(lilac|lavender|ungu|purple|violet)\b/i, hex: '#9f8fb8' },
  { pattern: /\b(abu|grey|gray|silver|ash)\b/i, hex: '#8e949e' },
];

function extractGarmentColorHex(namaProduk: string, sku: string): string {
  const text = `${namaProduk || ''} ${sku || ''}`.trim();
  for (let i = 0; i < GARMENT_COLOR_RULES.length; i++) {
    if (GARMENT_COLOR_RULES[i].pattern.test(text)) {
      return GARMENT_COLOR_RULES[i].hex;
    }
  }
  const key = (sku || namaProduk || 'SKU').toUpperCase();
  let hash = 0;
  for (let i = 0; i < Math.min(key.length, 10); i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_GARMENT_PALETTE[hash % FALLBACK_GARMENT_PALETTE.length];
}

function getSlotTopItemsSummary(slot: ComputedRackSlot | undefined): {
  swatchHexes: string[];
  hoverTitle: string;
} {
  if (!slot || slot.items.length === 0) {
    return {
      swatchHexes: [],
      hoverTitle: slot ? `${slot.lokasi} (Kosong)` : 'Kosong',
    };
  }
  const sorted = [...slot.items].sort((a, b) => b.qty - a.qty);
  const topSwatches: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < sorted.length && topSwatches.length < 6; i++) {
    const hex = extractGarmentColorHex(sorted[i].nama_produk, sorted[i].sku);
    if (!seen.has(hex) || sorted.length <= 4) {
      seen.add(hex);
      topSwatches.push(hex);
    }
  }
  const lines = sorted.slice(0, 3).map((it) => `${it.nama_produk || it.sku} (${it.qty} pcs)`);
  if (sorted.length > 3) lines.push(`+${sorted.length - 3} SKU lainnya`);
  return {
    swatchHexes: topSwatches,
    hoverTitle: `${slot.lokasi} · ${slot.currentQty}/${slot.isUnlimitedCapacity ? '∞' : slot.maxCapacity} pcs\n${lines.join('\n')}`,
  };
}

function buildBayFoldStacks(
  slot: ComputedRackSlot | undefined,
  columns: 3 | 4,
  defaultMaxCap: number
): string[][] {
  const qty = slot?.currentQty || 0;
  const maxCap = slot?.maxCapacity || defaultMaxCap || 75;
  const filledBayCountFloat = maxCap > 0 ? Math.min(1.15, qty / maxCap) * columns : 0;

  const items = slot?.items || [];
  let weightedPool: string[] = [];
  if (items.length > 0) {
    const sorted = [...items].sort((a, b) => b.qty - a.qty).slice(0, 8);
    const totalPickedQty = sorted.reduce((acc, it) => acc + Math.max(1, it.qty), 0);
    for (let i = 0; i < sorted.length; i++) {
      const hex = extractGarmentColorHex(sorted[i].nama_produk, sorted[i].sku);
      const weight = Math.max(1, Math.round((Math.max(1, sorted[i].qty) / totalPickedQty) * 12));
      for (let w = 0; w < weight; w++) weightedPool.push(hex);
    }
  }
  if (weightedPool.length === 0) {
    weightedPool = [FALLBACK_GARMENT_PALETTE[0]];
  }

  let poolCursor = 0;
  const bays: string[][] = [];
  for (let colIdx = 0; colIdx < columns; colIdx++) {
    const bayFill = Math.max(0, Math.min(1, filledBayCountFloat - colIdx));
    const stackCount = bayFill <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil(bayFill * 6)));
    const layers: string[] = [];
    for (let l = 0; l < stackCount; l++) {
      layers.push(weightedPool[poolCursor % weightedPool.length]);
      poolCursor++;
    }
    bays.push(layers);
  }
  return bays;
}

/**
 * Tactile shelf compartment preserving the clean WMS card frame while rendering
 * warm wood plank depth, an embedded status stripe, and realistic stacked garment folds.
 */
const ShelfBayFoldedStack: React.FC<{
  productLayers: string[];
  tone: VisualTone;
  foldColorMode: 'PRODUCT' | 'STATUS';
}> = ({ productLayers, tone, foldColorMode }) => {
  const hasLayers = productLayers.length > 0;

  return (
    <div
      className={`h-[50px] rounded-t-md border border-b-[4px] px-1.5 pt-1 pb-[2px] flex flex-col-reverse justify-start gap-[1.5px] relative overflow-visible transition-colors ${
        hasLayers
          ? 'bg-[#f8f7f4] dark:bg-[#101725] border-slate-200/80 dark:border-slate-800 border-b-[#c29b73]/85 dark:border-b-[#7c5e3f]/90 shadow-[inset_0_3px_5px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_3px_6px_rgba(0,0,0,0.32)]'
          : 'bg-slate-100/60 dark:bg-slate-900/45 border-slate-200/70 dark:border-slate-800/80 border-b-[#cbb092]/55 dark:border-b-[#5b4730]/60'
      }`}
    >
      {hasLayers &&
        productLayers.map((productHex, idx) => {
          const foldHex =
            foldColorMode === 'PRODUCT'
              ? productHex
              : tone.statusLayerHex[idx % 2];
          return (
            <div
              key={idx}
              className={`h-[6px] rounded-[2px_4px_4px_2px] transition-all duration-300 ${
                idx % 2 === 1 ? 'ml-[1.5px] -mr-[0.5px]' : ''
              }`}
              style={{
                backgroundColor: foldHex,
                boxShadow:
                  'inset 0 -1px 0 rgba(0,0,0,0.20), inset 3px 0 0 rgba(255,255,255,0.22), inset -2px 0 0 rgba(0,0,0,0.07)',
              }}
            />
          );
        })}

      {hasLayers && tone.plankStatusHex !== 'transparent' && (
        <span
          className="pointer-events-none absolute left-[18%] right-[18%] -bottom-[3.5px] h-[2.5px] rounded-full"
          style={{ backgroundColor: tone.plankStatusHex }}
        />
      )}
    </div>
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
  const [foldColorMode, setFoldColorMode] = useState<'PRODUCT' | 'STATUS'>('PRODUCT');

  const filteredLocSet = useMemo(
    () => new Set(filteredSlots.map((s) => s.lokasi.toUpperCase())),
    [filteredSlots]
  );

  // Build RACK zone sections with unit elevation cards (each unit has 3 or 4 columns + overhead Koli deck)
  const rackZoneSections = useMemo(() => {
    const sections: Array<{
      zone: RackZoneRule;
      units: Array<{
        unit: RackUnitConfig;
        tiers: Array<{
          loc: string;
          slot?: ComputedRackSlot;
          bayStacks: string[][];
          hoverTitle: string;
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
          const bayStacks = buildBayFoldStacks(slot, u.columns, zone.defaultMaxCapacity || 75);
          const { hoverTitle } = getSlotTopItemsSummary(slot);
          return { loc, slot, bayStacks, hoverTitle };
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
        entries: Array<{ slot: ComputedRackSlot; swatchHexes: string[]; hoverTitle: string }>;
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
      const { swatchHexes, hoverTitle } = getSlotTopItemsSummary(slot);
      grp.entries.push({ slot, swatchHexes, hoverTitle });
    }

    return Array.from(groupsMap.values());
  }, [filteredSlots]);

  const handleCardInteraction = (e: React.MouseEvent, lokasi: string) => {
    if (canMultiSelectRacks && (isMultiSelectMode || e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault();
      onToggleMultiRack(lokasi, e.shiftKey);
      return;
    }
    onSelectRack(lokasi);
  };

  if (rackZoneSections.length === 0 && koliBoxGroups.length === 0) {
    return (
      <div className="py-12 text-center bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl text-xs text-slate-500">
        Tidak ada rak bertingkat atau Koli yang sesuai filter saat ini.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Compact Legend & Fold Color Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 min-w-0">
        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <span>Tinggi lipatan = keterisian</span>
          <span className="inline-flex items-center gap-1.5">
            <span>Garis papan = status:</span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Tersedia
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> Hampir Penuh
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> Overload
            </span>
          </span>
        </div>

        <div className="bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700 inline-flex items-center text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setFoldColorMode('PRODUCT')}
            className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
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

          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 min-[2000px]:grid-cols-4 gap-3.5">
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

              return (
                <div
                  key={unit.id}
                  className="bg-white dark:bg-[#131d31] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-2xs"
                >
                  {/* Unit Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {unit.label}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {unit.columns} Sekat
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400 font-semibold">
                        {totalQty}/{totalMax}
                      </span>
                      <span className={`font-black ${unitTone.text}`}>{fillPercent}%</span>
                    </div>
                  </div>

                  {/* Overhead Koli Deck (Aligned Directly Above Top Rack Shelf) */}
                  {overheadKoli.length > 0 && (
                    <div className="space-y-1.5 border-b border-dashed border-slate-200 dark:border-slate-800 pb-2">
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 dark:text-slate-500 px-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Package className="w-3 h-3 shrink-0" />
                          <span>Koli Atas</span>
                        </span>
                        {overheadQty > 0 && (
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 font-bold">
                            {overheadQty} pcs
                          </span>
                        )}
                      </div>

                      <div
                        className={`grid gap-1.5 ${
                          unit.columns === 3 ? 'grid-cols-3' : 'grid-cols-4'
                        }`}
                      >
                        {overheadKoli.map(({ loc, slot }) => {
                          const upperLoc = loc.toUpperCase();
                          const isSelected = selectedMultiLocs.has(upperLoc);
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
                              onClick={(e) => handleCardInteraction(e, upperLoc)}
                              className={`rounded-lg border px-2 py-1.5 text-left transition-all cursor-pointer flex flex-col gap-1 ${
                                isSelected
                                  ? 'border-indigo-500 ring-2 ring-indigo-500/25 bg-indigo-50/50 dark:bg-indigo-950/30'
                                  : `${tone.koliBg} hover:border-indigo-400 dark:hover:border-indigo-500`
                              }`}
                              title={`Koli ${upperLoc}: ${qty}/${maxCap} pcs (${pct}%)`}
                            >
                              <div className="mx-auto w-5 h-[2px] rounded-full bg-[#c8a87c]/80 dark:bg-[#7c5e3f] -mt-0.5" />
                              <div className="flex items-center justify-between gap-1 min-w-0">
                                <span className="font-mono text-[10px] font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {upperLoc}
                                </span>
                                <span className="inline-flex items-center gap-1 shrink-0">
                                  {activeTask && (
                                    <span
                                      className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse"
                                      title={`Tugas Putaway aktif: ${activeTask.invoice_putaway}`}
                                    />
                                  )}
                                  <span className={`font-mono text-[9.5px] font-bold tabular-nums ${tone.text}`}>
                                    {pct}%
                                  </span>
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <div className="h-1 flex-1 rounded-full bg-slate-200/80 dark:bg-slate-700/80 overflow-hidden">
                                  <div
                                    className={`h-full origin-left transition-transform duration-300 ${tone.barBg}`}
                                    style={{
                                      transform: `scaleX(${Math.min(1, Math.max(0, pct / 100))})`,
                                    }}
                                  />
                                </div>
                                <span className="font-mono text-[9px] text-slate-400 tabular-nums shrink-0">
                                  {qty}/{maxCap}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Soft Architectural Steel Rack Frame */}
                  <div>
                    <div className="rounded-xl border border-slate-200/90 dark:border-slate-700/80 border-x-[3px] border-x-slate-300 dark:border-x-slate-600 bg-slate-100/55 dark:bg-[#0d1424] p-1.5 space-y-1.5">
                      {tiers.map(({ loc, slot, bayStacks, hoverTitle }) => {
                        const upperLoc = loc.toUpperCase();
                        const isSelected = selectedMultiLocs.has(upperLoc);
                        const isFilteredMatch = filteredLocSet.has(upperLoc);
                        const status: RackStatusLevel = slot?.status || 'EMPTY';
                        const tone = getVisualTone(status);
                        const qty = slot?.currentQty || 0;
                        const maxCap = slot?.maxCapacity || zone.defaultMaxCapacity || 75;
                        const pct = slot?.fillPercent || 0;
                        const reservedIncoming = reservedDestQtyMap.get(upperLoc) || 0;

                        return (
                          <button
                            key={loc}
                            type="button"
                            onClick={(e) => handleCardInteraction(e, upperLoc)}
                            title={hoverTitle}
                            className={`w-full text-left rounded-lg bg-white dark:bg-[#162033] border p-2 space-y-1.5 transition-all duration-150 cursor-pointer group/tier ${
                              isSelected
                                ? 'border-indigo-500 ring-2 ring-indigo-500/25 bg-indigo-50/40 dark:bg-indigo-950/25'
                                : `${tone.cardBorder} hover:border-indigo-400 dark:hover:border-indigo-500`
                            } ${isFilteredMatch ? '' : 'opacity-40'}`}
                          >
                            {/* Tier Header Strip */}
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {canMultiSelectRacks && (
                                  <span
                                    className={`shrink-0 transition-opacity ${
                                      isMultiSelectMode || isSelected
                                        ? 'opacity-100'
                                        : 'opacity-0 group-hover/tier:opacity-100'
                                    }`}
                                  >
                                    {isSelected ? (
                                      <CheckSquare className="w-3.5 h-3.5 text-indigo-600 dark:text-amber-400" />
                                    ) : (
                                      <Square className="w-3.5 h-3.5 text-slate-400" />
                                    )}
                                  </span>
                                )}
                                <span className="font-mono text-xs font-black text-slate-900 dark:text-white tracking-tight truncate">
                                  {upperLoc}
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap">
                                  {slot?.skuCount || 0} SKU
                                </span>
                                {reservedIncoming > 0 && (
                                  <span className="px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono text-[9.5px] font-bold whitespace-nowrap">
                                    +{reservedIncoming} Putaway
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 font-semibold">
                                  {qty}/{maxCap}
                                </span>
                                <span className={`text-[11px] font-black ${tone.text}`}>
                                  {status === 'OVERLOAD' ? 'OVER' : `${pct}%`}
                                </span>
                              </div>
                            </div>

                            {/* 3 or 4 Shelf Compartments with Realistic Folded Garment Stacks */}
                            <div
                              className={`grid gap-1.5 ${
                                unit.columns === 3 ? 'grid-cols-3' : 'grid-cols-4'
                              }`}
                            >
                              {bayStacks.map((productLayers, colIdx) => (
                                <ShelfBayFoldedStack
                                  key={colIdx}
                                  productLayers={productLayers}
                                  tone={tone}
                                  foldColorMode={foldColorMode}
                                />
                              ))}
                            </div>

                            {/* Sleek Tier Progress Bar */}
                            <div className="h-1 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full origin-left transition-transform duration-300 ${tone.barBg}`}
                                style={{
                                  transform: `scaleX(${Math.min(1, Math.max(0, pct / 100))})`,
                                }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Subtle Architectural Rack Legs */}
                    <div
                      className="mx-2 h-1.5 border-x-[3px] border-x-slate-300 dark:border-x-slate-600"
                      aria-hidden="true"
                    />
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
                {grp.entries.map(({ slot, swatchHexes, hoverTitle }) => {
                  const upperLoc = slot.lokasi.toUpperCase();
                  const isSelected = selectedMultiLocs.has(upperLoc);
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
                      onClick={(e) => handleCardInteraction(e, upperLoc)}
                      title={hoverTitle}
                      className={`rounded-xl border bg-white dark:bg-[#131d31] p-2.5 text-left transition-all duration-150 hover:border-indigo-400 dark:hover:border-indigo-500 cursor-pointer flex flex-col justify-between min-h-[104px] relative overflow-hidden ${
                        isSelected
                          ? 'ring-2 ring-indigo-600 dark:ring-amber-400 border-indigo-600 dark:border-amber-400'
                          : tone.cardBorder
                      }`}
                    >
                      {/* Subtle Kraft Tape Flap Indicator */}
                      <div className="w-8 h-[3px] rounded-b-full bg-[#c8a87c]/80 dark:bg-[#7c5e3f] mx-auto -mt-2.5 mb-1.5" />

                      <div className="space-y-0.5">
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="flex items-center gap-1 min-w-0">
                            <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-mono font-black text-xs text-slate-900 dark:text-white truncate">
                              {cardTitle}
                            </span>
                            {activeTask && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse shrink-0"
                                title={`Tugas Putaway aktif: ${activeTask.invoice_putaway}`}
                              />
                            )}
                          </div>
                          <span className={`font-mono text-[11px] font-black tabular-nums shrink-0 ${tone.text}`}>
                            {slot.isUnlimitedCapacity ? '∞' : `${slot.fillPercent}%`}
                          </span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                          {slot.category}
                        </div>
                      </div>

                      <div className="mt-2 space-y-1.5 w-full">
                        {foldColorMode === 'PRODUCT' && swatchHexes.length > 0 && (
                          <div className="flex items-center gap-1 overflow-hidden">
                            {swatchHexes.slice(0, 5).map((hex, i) => (
                              <span
                                key={i}
                                className="w-2.5 h-1.5 rounded-[2px] border border-black/10 dark:border-white/15 shrink-0"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        )}
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full origin-left transition-transform duration-300 ${tone.barBg}`}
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
    </div>
  );
};
