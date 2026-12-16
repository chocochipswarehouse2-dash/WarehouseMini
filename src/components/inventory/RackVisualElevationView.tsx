import React, { useMemo } from 'react';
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
  layerPrimary: string;
  layerSecondary: string;
  bayTint: string;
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
        layerPrimary: 'bg-rose-500/85 dark:bg-rose-500/80',
        layerSecondary: 'bg-rose-400/65 dark:bg-rose-400/55',
        bayTint: 'bg-rose-50/40 dark:bg-rose-950/20',
        koliBg: 'bg-rose-50/60 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/70',
      };
    case 'FULL':
    case 'WARNING':
      return {
        label: status === 'FULL' ? 'Penuh' : 'Hampir Penuh',
        cardBorder: 'border-amber-200 dark:border-amber-900/70',
        text: 'text-amber-600 dark:text-amber-400',
        barBg: 'bg-amber-500',
        layerPrimary: 'bg-amber-500/85 dark:bg-amber-500/80',
        layerSecondary: 'bg-amber-400/60 dark:bg-amber-400/50',
        bayTint: 'bg-amber-50/35 dark:bg-amber-950/20',
        koliBg: 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/70',
      };
    case 'SAFE':
      return {
        label: 'Tersedia',
        cardBorder: 'border-emerald-200 dark:border-emerald-900/60',
        text: 'text-emerald-600 dark:text-emerald-400',
        barBg: 'bg-emerald-500',
        layerPrimary: 'bg-emerald-500/80 dark:bg-emerald-500/75',
        layerSecondary: 'bg-emerald-400/55 dark:bg-emerald-400/45',
        bayTint: 'bg-emerald-50/30 dark:bg-emerald-950/15',
        koliBg: 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60',
      };
    case 'EMPTY':
    default:
      return {
        label: 'Kosong',
        cardBorder: 'border-slate-200/90 dark:border-slate-800',
        text: 'text-slate-400 dark:text-slate-500',
        barBg: 'bg-slate-300 dark:bg-slate-700',
        layerPrimary: '',
        layerSecondary: '',
        bayTint: 'bg-slate-100/55 dark:bg-slate-900/50',
        koliBg: 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/70',
      };
  }
}

/**
 * Refined architectural shelf compartment rendering clean folded textile layers
 * proportional to bay occupancy (0..1), matching WMS light/dark card aesthetics.
 */
const ShelfBayFoldedStack: React.FC<{
  fillRatio: number;
  tone: VisualTone;
}> = ({ fillRatio, tone }) => {
  const clamped = Math.max(0, Math.min(1, fillRatio));
  const stackCount = clamped <= 0 ? 0 : Math.max(1, Math.min(5, Math.ceil(clamped * 5)));

  return (
    <div
      className={`h-9 rounded-md border border-slate-200/70 dark:border-slate-800/80 px-1.5 pt-1.5 pb-1 flex flex-col justify-end gap-[2px] relative overflow-hidden transition-colors ${
        stackCount > 0 ? tone.bayTint : 'bg-slate-100/50 dark:bg-slate-900/45'
      }`}
    >
      {stackCount > 0 ? (
        <div className="w-full flex flex-col-reverse justify-start gap-[2px]">
          {Array.from({ length: stackCount }, (_, idx) => {
            const isTop = idx === stackCount - 1;
            const colorClass = idx % 2 === 0 ? tone.layerPrimary : tone.layerSecondary;
            return (
              <div
                key={idx}
                className={`h-[4px] rounded-[2px] transition-all duration-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] ${colorClass} ${
                  isTop ? 'w-[92%] mx-auto' : 'w-full'
                }`}
              />
            );
          })}
        </div>
      ) : (
        <div className="h-[2px] w-2/3 mx-auto rounded-full bg-slate-200/70 dark:bg-slate-800" />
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
        tiers: Array<{ loc: string; slot?: ComputedRackSlot }>;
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
          return { loc, slot };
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
      { zoneId: string; zoneName: string; area: string; slots: ComputedRackSlot[] }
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
          slots: [],
        };
        groupsMap.set(gKey, grp);
      }
      grp.slots.push(slot);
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
    <div className="space-y-6">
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
                              <div className="mx-auto w-5 h-[2px] rounded-full bg-slate-300/80 dark:bg-slate-600/80 -mt-0.5" />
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
                      {tiers.map(({ loc, slot }) => {
                        const upperLoc = loc.toUpperCase();
                        const isSelected = selectedMultiLocs.has(upperLoc);
                        const isFilteredMatch = filteredLocSet.has(upperLoc);
                        const status: RackStatusLevel = slot?.status || 'EMPTY';
                        const tone = getVisualTone(status);
                        const qty = slot?.currentQty || 0;
                        const maxCap = slot?.maxCapacity || zone.defaultMaxCapacity || 75;
                        const pct = slot?.fillPercent || 0;
                        const reservedIncoming = reservedDestQtyMap.get(upperLoc) || 0;

                        const totalRatio = maxCap > 0 ? qty / maxCap : 0;
                        const filledBayCountFloat = totalRatio * unit.columns;

                        return (
                          <button
                            key={loc}
                            type="button"
                            onClick={(e) => handleCardInteraction(e, upperLoc)}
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

                            {/* 3 or 4 Shelf Compartments with Minimalist Folded Garment Stacks */}
                            <div
                              className={`grid gap-1.5 ${
                                unit.columns === 3 ? 'grid-cols-3' : 'grid-cols-4'
                              }`}
                            >
                              {Array.from({ length: unit.columns }, (_, colIdx) => {
                                const bayFill = Math.max(0, Math.min(1, filledBayCountFloat - colIdx));
                                return (
                                  <ShelfBayFoldedStack
                                    key={colIdx}
                                    fillRatio={bayFill}
                                    tone={tone}
                                  />
                                );
                              })}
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
                  Wadah Koli / Box · {grp.slots.length} lokasi
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8 gap-2.5">
                {grp.slots.map((slot) => {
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
                      className={`rounded-xl border bg-white dark:bg-[#131d31] p-2.5 text-left transition-all duration-150 hover:border-indigo-400 dark:hover:border-indigo-500 cursor-pointer flex flex-col justify-between min-h-[100px] relative overflow-hidden ${
                        isSelected
                          ? 'ring-2 ring-indigo-600 dark:ring-amber-400 border-indigo-600 dark:border-amber-400'
                          : tone.cardBorder
                      }`}
                    >
                      {/* Centered Box Tape Flap Indicator */}
                      <div className="w-8 h-[3px] rounded-b-full bg-slate-200 dark:bg-slate-700 mx-auto -mt-2.5 mb-1.5" />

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

                      <div className="mt-2.5 space-y-1.5 w-full">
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
