import React, { useMemo } from 'react';
import { Boxes, CheckSquare, Package, Settings2, Square } from 'lucide-react';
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

function getVisualTone(status: RackStatusLevel) {
  switch (status) {
    case 'OVERLOAD':
      return {
        label: 'Overload',
        badge: 'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
        border: 'border-rose-300 dark:border-rose-800/80',
        fillHex: '#e11d48',
        fillSoftHex: '#fecdd3',
        text: 'text-rose-600 dark:text-rose-400',
      };
    case 'FULL':
    case 'WARNING':
      return {
        label: status === 'FULL' ? 'Penuh' : 'Hampir Penuh',
        badge: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        border: 'border-amber-300 dark:border-amber-800/70',
        fillHex: '#f59e0b',
        fillSoftHex: '#fde68a',
        text: 'text-amber-600 dark:text-amber-400',
      };
    case 'SAFE':
      return {
        label: 'Tersedia',
        badge: 'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        border: 'border-emerald-200 dark:border-emerald-800/60',
        fillHex: '#10b981',
        fillSoftHex: '#a7f3d0',
        text: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'EMPTY':
    default:
      return {
        label: 'Kosong',
        badge: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        border: 'border-slate-200 dark:border-slate-800',
        fillHex: '#94a3b8',
        fillSoftHex: '#e2e8f0',
        text: 'text-slate-500 dark:text-slate-400',
      };
  }
}

/**
 * Animated SVG folded garment stack inside a single rack bay compartment.
 */
const RackBayGarmentSvg: React.FC<{
  fillRatio: number; // 0..1.35 for this individual bay
  status: RackStatusLevel;
}> = ({ fillRatio, status }) => {
  const clamped = Math.max(0, Math.min(1, fillRatio));
  const stackCount = clamped <= 0 ? 0 : Math.max(1, Math.min(5, Math.ceil(clamped * 5)));
  const tone = getVisualTone(status);

  if (stackCount === 0) {
    return (
      <svg viewBox="0 0 48 34" className="w-full h-7 opacity-40" aria-hidden="true">
        <rect
          x="6"
          y="8"
          width="36"
          height="20"
          rx="3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="3 2"
          className="text-slate-300 dark:text-slate-600"
        />
      </svg>
    );
  }

  const layers = Array.from({ length: stackCount }, (_, idx) => idx);
  return (
    <svg viewBox="0 0 48 34" className="w-full h-7 transition-all duration-300" aria-hidden="true">
      {layers.map((idx) => {
        const y = 26 - idx * 5;
        const isTop = idx === stackCount - 1;
        return (
          <g key={idx} className="transition-all duration-300">
            <rect
              x="5"
              y={y}
              width="38"
              height="4.4"
              rx="1.8"
              fill={isTop ? tone.fillHex : tone.fillSoftHex}
              stroke={tone.fillHex}
              strokeWidth="0.8"
            />
            {isTop && (
              <path
                d={`M18 ${y + 0.3} Q24 ${y + 2.4} 30 ${y + 0.3}`}
                fill="none"
                stroke="#ffffff"
                strokeWidth="1"
                strokeLinecap="round"
                opacity="0.85"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
};

/**
 * Animated SVG cardboard/Koli container box showing internal fill height.
 */
const KoliBoxFillSvg: React.FC<{
  fillPercent: number;
  status: RackStatusLevel;
  compact?: boolean;
}> = ({ fillPercent, status, compact = false }) => {
  const tone = getVisualTone(status);
  const ratio = Math.max(0, Math.min(1, fillPercent / 100));
  const fillH = Math.round(ratio * 24);
  const fillY = 32 - fillH;

  return (
    <svg
      viewBox="0 0 44 38"
      className={compact ? 'w-7 h-6 shrink-0' : 'w-9 h-8 shrink-0'}
      aria-hidden="true"
    >
      {/* Box Top Flaps */}
      <path
        d="M5 9 L11 4 H33 L39 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        className="text-amber-700/70 dark:text-amber-400/70"
      />
      {/* Box Body */}
      <rect
        x="5"
        y="9"
        width="34"
        height="24"
        rx="3"
        fill="currentColor"
        className="text-amber-50/70 dark:text-slate-800/80"
        stroke="currentColor"
        strokeWidth="1.5"
        style={{ stroke: tone.fillHex }}
      />
      {/* Animated Inner Fill Level */}
      {fillH > 0 && (
        <rect
          x="6.5"
          y={fillY}
          width="31"
          height={fillH}
          rx="1.8"
          fill={tone.fillHex}
          opacity={status === 'OVERLOAD' ? 0.92 : 0.72}
          className="transition-all duration-500"
        />
      )}
      {/* Center Tape Line */}
      <line
        x1="22"
        y1="4"
        x2="22"
        y2="14"
        stroke={tone.fillHex}
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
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

  // Build RACK zone sections with unit elevation cards (each unit has 3 or 4 columns + overhead Koli row)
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
      }>;
    }> = [];

    for (const zone of config.zones || []) {
      if (resolveZoneStorageType(zone) !== 'RACK') continue;
      if (selectedBuildingId !== 'ALL') {
        const zWh = zone.warehouseId || getDefaultWarehouseIdForZone(zone);
        if (zWh !== selectedBuildingId) continue;
      }

      const resolvedUnits = resolveZoneRackUnits(zone, config);
      const visibleUnits: typeof sections[number]['units'] = [];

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

        const overheadKoli = u.overheadKoliLocations.map((loc) => ({
          loc,
          slot: slotByLokasi.get(loc.toUpperCase()) || slotByLokasi.get(loc),
        }));

        visibleUnits.push({
          unit: u,
          tiers,
          overheadKoli,
          totalQty,
          totalMax,
          fillPercent: totalMax > 0 ? Math.round((totalQty / totalMax) * 100) : 0,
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

  const handleCardInteraction = (
    e: React.MouseEvent,
    lokasi: string
  ) => {
    if (canMultiSelectRacks && (isMultiSelectMode || e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault();
      onToggleMultiRack(lokasi, e.shiftKey);
      return;
    }
    onSelectRack(lokasi);
  };

  if (rackZoneSections.length === 0 && koliBoxGroups.length === 0) {
    return (
      <div className="py-12 text-center bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl text-xs text-slate-500">
        Tidak ada rak bertingkat atau Koli yang sesuai filter saat ini.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. VISUAL RACK ELEVATION SECTIONS (Rak Bertingkat + Koli Atas) */}
      {rackZoneSections.map(({ zone, units }) => (
        <section key={zone.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {zone.zoneName}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {zone.category} · {units.length} Unit Rak
              </span>
            </div>
            {canManageCapacityConfig && onOpenRackUnitsSetup && (
              <button
                type="button"
                onClick={() => onOpenRackUnitsSetup(zone.id)}
                className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Atur Sekat &amp; Koli Atas</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {units.map(({ unit, tiers, overheadKoli, totalQty, totalMax, fillPercent }) => (
              <div
                key={unit.id}
                className="bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-2xs"
              >
                {/* Unit Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {unit.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {unit.columns} Sekat
                    </span>
                  </div>
                  <div className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                    {totalQty}/{totalMax} pcs ({fillPercent}%)
                  </div>
                </div>

                {/* Overhead Koli Row (Directly Above Top Shelf) */}
                {overheadKoli.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <Boxes className="w-3 h-3" />
                      <span>Koli di Atas Rak</span>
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
                            className={`p-1.5 rounded-xl border text-left transition-all cursor-pointer relative flex flex-col justify-between gap-1 ${
                              isSelected
                                ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-950/30'
                                : `${tone.border} bg-amber-50/40 dark:bg-amber-950/15 hover:border-amber-400`
                            }`}
                            title={`Koli ${upperLoc}: ${qty}/${maxCap} pcs (${pct}%)`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-black text-[10.5px] text-slate-900 dark:text-white truncate">
                                {upperLoc}
                              </span>
                              {activeTask && (
                                <span
                                  className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse shrink-0"
                                  title={`Tugas Putaway aktif: ${activeTask.invoice_putaway}`}
                                />
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-1">
                              <KoliBoxFillSvg fillPercent={pct} status={status} compact />
                              <div className="text-right leading-tight">
                                <div className={`font-mono font-black text-[10px] ${tone.text}`}>
                                  {pct}%
                                </div>
                                <div className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                                  {qty}/{maxCap}
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Steel Rack Frame (Top-to-Bottom Tiers + 3/4 Bays per Tier + Rack Legs) */}
                <div className="relative">
                  <div className="border-2 border-slate-700 dark:border-slate-500 rounded-t-lg overflow-hidden divide-y-2 divide-slate-700 dark:divide-slate-500 bg-slate-50/60 dark:bg-[#0E1420]">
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

                      // Distribute visual fullness smoothly across the unit's 3 or 4 bays
                      const totalRatio = maxCap > 0 ? qty / maxCap : 0;
                      const filledBayCountFloat = totalRatio * unit.columns;

                      return (
                        <div
                          key={loc}
                          onClick={(e) => handleCardInteraction(e, upperLoc)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/30 ring-2 ring-inset ring-indigo-500'
                              : isFilteredMatch
                                ? 'hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
                                : 'opacity-45'
                          }`}
                        >
                          {/* Tier Status Strip */}
                          <div className="px-2.5 py-1 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-[#131d31]/80 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {isMultiSelectMode && canMultiSelectRacks && (
                                <span className="text-indigo-600 dark:text-indigo-400 shrink-0">
                                  {isSelected ? (
                                    <CheckSquare className="w-3.5 h-3.5" />
                                  ) : (
                                    <Square className="w-3.5 h-3.5" />
                                  )}
                                </span>
                              )}
                              <span className="font-mono font-black text-slate-900 dark:text-white">
                                {upperLoc}
                              </span>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {slot?.skuCount || 0} SKU
                              </span>
                              {reservedIncoming > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono text-[9.5px] font-bold">
                                  +{reservedIncoming} Putaway
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                              <span className="text-[10.5px] text-slate-600 dark:text-slate-300 font-bold">
                                {qty}/{maxCap}
                              </span>
                              <span
                                className={`px-1.5 py-0.2 rounded border text-[9.5px] font-extrabold ${tone.badge}`}
                              >
                                {status === 'OVERLOAD' ? 'OVER' : `${pct}%`}
                              </span>
                            </div>
                          </div>

                          {/* 3 or 4 Bay Compartments with Garment Stack SVG */}
                          <div
                            className={`grid divide-x-2 divide-slate-700/80 dark:divide-slate-600 ${
                              unit.columns === 3 ? 'grid-cols-3' : 'grid-cols-4'
                            }`}
                          >
                            {Array.from({ length: unit.columns }, (_, colIdx) => {
                              const bayFill = Math.max(0, Math.min(1, filledBayCountFloat - colIdx));
                              return (
                                <div
                                  key={colIdx}
                                  className="py-1.5 px-1 flex flex-col items-center justify-end min-h-[42px]"
                                >
                                  <RackBayGarmentSvg fillRatio={bayFill} status={status} />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Rack Feet / Legs (matches user's drawing) */}
                  <div className="flex justify-between px-0.5" aria-hidden="true">
                    <div className="w-1 h-3 bg-slate-700 dark:bg-slate-500 rounded-b" />
                    <div className="w-1 h-3 bg-slate-700 dark:bg-slate-500 rounded-b" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* 2. KOLI / BOX CONTAINERS (Kolian R/V/Z/KF/KG, Perbaikan CC/PMK/DF/SORTIR, Transit X) */}
      {koliBoxGroups.length > 0 && (
        <section className="space-y-4">
          {koliBoxGroups.map((grp) => (
            <div key={grp.zoneId} className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 px-1">
                <Package className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {grp.zoneName}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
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

                  return (
                    <button
                      key={slot.lokasi}
                      type="button"
                      onClick={(e) => handleCardInteraction(e, upperLoc)}
                      className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer space-y-2 bg-white dark:bg-[#161F30] ${
                        isSelected
                          ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                          : `${tone.border} hover:border-amber-400`
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="font-mono font-black text-xs text-slate-900 dark:text-white truncate">
                            {cardTitle}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                            {slot.category}
                          </div>
                        </div>
                        {activeTask && (
                          <span
                            className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse shrink-0 mt-1"
                            title={`Tugas Putaway aktif: ${activeTask.invoice_putaway}`}
                          />
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <KoliBoxFillSvg fillPercent={slot.fillPercent} status={slot.status} />
                        <div className="text-right font-mono tabular-nums">
                          <div className={`text-xs font-black ${tone.text}`}>
                            {slot.isUnlimitedCapacity ? '∞' : `${slot.fillPercent}%`}
                          </div>
                          <div className="text-[10.5px] text-slate-600 dark:text-slate-300 font-bold">
                            {slot.currentQty}/{slot.isUnlimitedCapacity ? '∞' : slot.maxCapacity}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {slot.skuCount > 0 ? `${slot.skuCount} SKU` : 'Kosong'}
                          </div>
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
