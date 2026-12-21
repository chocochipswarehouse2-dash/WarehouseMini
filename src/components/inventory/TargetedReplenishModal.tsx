import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  ClipboardList,
  Layers,
  Loader2,
  MapPin,
  Package,
  Sparkles,
  X,
} from 'lucide-react';
import { NumberInput } from '../common/NumberInput';
import {
  generateTargetedRackReplenishPlan,
  type ComputedRackSlot,
  type EnrichedCatalogEntry,
  type RackCapacityConfig,
  type SimulationMove,
  type SlowMovingWindowDays,
  type SkuVelocityInfo,
  type TargetedRackReplenishPlan,
  type TargetedReplenishItem,
} from '../../services/rackCapacityService';
import { SLOW_MOVING_WINDOW_OPTIONS } from '../../services/skuVelocityService';
import {
  broadcastPutawayRealtime,
  createPutawayTask,
  fetchLivePutawaySourceStock,
} from '../../services/putawayService';
import { saveActivePutawaySession } from '../../services/scannerOutboxService';
import type { PutawaySourceBucket, PutawayTask, PutawayTaskItem } from '../../types';

export interface TargetedReplenishModalProps {
  isOpen: boolean;
  targetLocations: string[];
  allSlots: ComputedRackSlot[];
  config: RackCapacityConfig;
  activeTasks: PutawayTask[];
  simulationMoves: SimulationMove[];
  reservedSourceQtyMap: Map<string, number>;
  reservedDestQtyMap: Map<string, number>;
  catalogMap: Map<string, EnrichedCatalogEntry>;
  overheadKoliByTargetRack?: Map<string, string[]>;
  velocityMap?: Map<string, SkuVelocityInfo> | null;
  slowMovingWindowDays?: SlowMovingWindowDays;
  onChangeSlowMovingDays?: (days: SlowMovingWindowDays) => void;
  currentUser: string;
  canUsePutaway: boolean;
  onClose: () => void;
  onApplyToSimulationMoves: (moves: SimulationMove[]) => void;
  onPutawayTaskCreated: (task: PutawayTask) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

function consumeBucketsForQty(
  buckets: PutawaySourceBucket[],
  qtyNeeded: number
): PutawaySourceBucket[] {
  let rem = qtyNeeded;
  const slice: PutawaySourceBucket[] = [];
  for (const b of buckets) {
    if (rem <= 0) break;
    const avail = Math.max(0, Number(b.qty) || 0);
    if (avail <= 0) continue;
    const take = Math.min(rem, avail);
    slice.push({
      lokasiExact: b.lokasiExact,
      areaExact: b.areaExact,
      qty: take,
    });
    b.qty = avail - take;
    rem -= take;
  }
  return slice;
}

export const TargetedReplenishModal: React.FC<TargetedReplenishModalProps> = ({
  isOpen,
  targetLocations,
  allSlots,
  config,
  activeTasks,
  simulationMoves,
  reservedSourceQtyMap,
  reservedDestQtyMap,
  catalogMap,
  overheadKoliByTargetRack,
  velocityMap,
  slowMovingWindowDays = 60,
  onChangeSlowMovingDays,
  currentUser,
  canUsePutaway,
  onClose,
  onApplyToSimulationMoves,
  onPutawayTaskCreated,
  onNotify,
}) => {
  const defaultThreshold = Math.max(0, Number(config.refillTriggerThreshold) || 3);
  const defaultMaxPerSku = Math.max(3, Number(config.refillMaxPerSkuAbcd) || 12);
  const defaultSafeCap = Math.max(50, Math.min(100, Number(config.safeOccupancyCapPercent) || 75));

  const [triggerThreshold, setTriggerThreshold] = useState<number>(defaultThreshold);
  const [includeZeroOnly, setIncludeZeroOnly] = useState<boolean>(false);
  const [maxPerSku, setMaxPerSku] = useState<number>(defaultMaxPerSku);
  const [safeOccupancyPercent, setSafeOccupancyPercent] = useState<number>(defaultSafeCap);
  const [sourceMode, setSourceMode] = useState<'KOLI_ONLY' | 'KOLI_AND_TRANSIT'>('KOLI_ONLY');
  const [categoryMode, setCategoryMode] = useState<'STRICT' | 'ALL'>('STRICT');
  const [viewGroupMode, setViewGroupMode] = useState<'TARGET' | 'KOLI'>('TARGET');

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [customQtyByKey, setCustomQtyByKey] = useState<Record<string, number>>({});
  const [isSubmittingPutaway, setIsSubmittingPutaway] = useState(false);

  const targetsKey = useMemo(
    () =>
      isOpen
        ? targetLocations
            .map((l) => String(l || '').trim().toUpperCase())
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
            .join(',')
        : '',
    [isOpen, targetLocations]
  );

  // Reset options cleanly whenever modal opens for a new rack selection
  useEffect(() => {
    if (!isOpen) return;
    setTriggerThreshold(defaultThreshold);
    setIncludeZeroOnly(false);
    setMaxPerSku(defaultMaxPerSku);
    setSafeOccupancyPercent(defaultSafeCap);
    setSourceMode('KOLI_ONLY');
    setCategoryMode('STRICT');
    setViewGroupMode('TARGET');
  }, [isOpen, targetsKey, defaultThreshold, defaultMaxPerSku, defaultSafeCap]);

  const plan = useMemo<TargetedRackReplenishPlan>(() => {
    if (!isOpen || targetLocations.length === 0) {
      return {
        targetRacks: [],
        items: [],
        totalRecommendedPcs: 0,
        totalRecommendedSkus: 0,
        totalSourceKoliRacks: 0,
        totalQualifyingPoolSkus: 0,
        totalQualifyingPoolPcs: 0,
        zeroStockSkusCount: 0,
        thinStockSkusCount: 0,
        unmatchedCategories: [],
      };
    }

    return generateTargetedRackReplenishPlan({
      targetLocations,
      allSlots,
      catalogMap,
      existingMoves: simulationMoves,
      reservedSourceQtyMap,
      reservedDestQtyMap,
      triggerThreshold,
      safeOccupancyPercent,
      maxPerSku,
      sourceMode,
      categoryMode,
      includeZeroOnly,
      overheadKoliByTargetRack,
      velocityMap,
      slowMovingWindowDays,
    });
  }, [
    isOpen,
    targetLocations,
    allSlots,
    catalogMap,
    simulationMoves,
    reservedSourceQtyMap,
    reservedDestQtyMap,
    triggerThreshold,
    safeOccupancyPercent,
    maxPerSku,
    sourceMode,
    categoryMode,
    includeZeroOnly,
    overheadKoliByTargetRack,
    velocityMap,
    slowMovingWindowDays,
  ]);

  // Reset checklist & editable qty whenever computed plan items change
  useEffect(() => {
    if (!isOpen) return;
    const keys = new Set<string>();
    const qtyInit: Record<string, number> = {};
    for (const item of plan.items) {
      keys.add(item.key);
      qtyInit[item.key] = item.recommendedQty;
    }
    setSelectedKeys(keys);
    setCustomQtyByKey(qtyInit);
  }, [isOpen, plan.items]);

  const liveSelectionSummary = useMemo(() => {
    if (!isOpen) {
      return {
        checkedItems: [] as TargetedReplenishItem[],
        totalPcs: 0,
        uniqueSkuCount: 0,
        sourceKoliCount: 0,
        targetRackCount: 0,
        incomingByRack: new Map<string, number>(),
      };
    }
    const checkedItems: TargetedReplenishItem[] = [];
    const skuSet = new Set<string>();
    const sourceSet = new Set<string>();
    const targetSet = new Set<string>();
    const incomingByRack = new Map<string, number>();
    let totalPcs = 0;

    for (const item of plan.items) {
      if (!selectedKeys.has(item.key)) continue;
      const rawQty = customQtyByKey[item.key] ?? item.recommendedQty;
      const qty = Math.min(item.availableInKoliQty, Math.max(0, Math.floor(Number(rawQty) || 0)));
      if (qty <= 0) continue;

      checkedItems.push({ ...item, recommendedQty: qty });
      skuSet.add(item.sku);
      sourceSet.add(item.fromLokasi.toUpperCase());
      targetSet.add(item.toLokasi.toUpperCase());
      incomingByRack.set(
        item.toLokasi.toUpperCase(),
        (incomingByRack.get(item.toLokasi.toUpperCase()) || 0) + qty
      );
      totalPcs += qty;
    }

    return {
      checkedItems,
      totalPcs,
      uniqueSkuCount: skuSet.size,
      sourceKoliCount: sourceSet.size,
      targetRackCount: targetSet.size,
      incomingByRack,
    };
  }, [isOpen, plan.items, selectedKeys, customQtyByKey]);

  const koliGroupedItems = useMemo(() => {
    if (!isOpen || viewGroupMode !== 'KOLI') return [];
    const map = new Map<
      string,
      {
        fromLokasi: string;
        fromArea: string;
        items: TargetedReplenishItem[];
        totalSelectedPcs: number;
      }
    >();
    for (const item of plan.items) {
      const k = item.fromLokasi.toUpperCase();
      let g = map.get(k);
      if (!g) {
        g = {
          fromLokasi: item.fromLokasi,
          fromArea: item.fromArea,
          items: [],
          totalSelectedPcs: 0,
        };
        map.set(k, g);
      }
      g.items.push(item);
      if (selectedKeys.has(item.key)) {
        const q = customQtyByKey[item.key] ?? item.recommendedQty;
        g.totalSelectedPcs += Math.max(0, Math.min(item.availableInKoliQty, Math.floor(Number(q) || 0)));
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.fromLokasi.localeCompare(b.fromLokasi, undefined, { numeric: true })
    );
  }, [isOpen, viewGroupMode, plan.items, selectedKeys, customQtyByKey]);

  if (!isOpen) return null;

  const toggleItem = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleAll = () => {
    if (selectedKeys.size === plan.items.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(plan.items.map((it) => it.key)));
    }
  };

  const handleApplyToChecklist = () => {
    if (liveSelectionSummary.checkedItems.length === 0) {
      onNotify?.('Pilih minimal 1 produk untuk dimasukkan ke daftar tugas picker.', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    const ts = Date.now();
    const moves: SimulationMove[] = liveSelectionSummary.checkedItems.map((it, idx) => ({
      id: `refill_${ts}_${idx + 1}`,
      fromLokasi: it.fromLokasi,
      toLokasi: it.toLokasi,
      sku: it.sku,
      nama_produk: it.nama_produk,
      size: it.size,
      category: it.categoryLabel,
      moveType: 'REFILL_KOLI',
      qty: it.recommendedQty,
      createdAt: nowIso,
    }));
    onApplyToSimulationMoves(moves);
  };

  const handleStartPutawayTask = async () => {
    if (liveSelectionSummary.checkedItems.length === 0) {
      onNotify?.('Pilih minimal 1 produk untuk memulai Tugas Putaway.', 'warning');
      return;
    }
    setIsSubmittingPutaway(true);
    try {
      const sourceLocs = Array.from(
        new Set(liveSelectionSummary.checkedItems.map((it) => it.fromLokasi.toUpperCase()))
      );
      const liveSourceItems = await fetchLivePutawaySourceStock(sourceLocs, catalogMap, activeTasks);
      const liveMap = new Map<
        string,
        {
          availableQty: number;
          source_area: string;
          kategori: string;
          buckets: PutawaySourceBucket[];
        }
      >();
      for (const live of liveSourceItems) {
        liveMap.set(`${live.source_lokasi.toUpperCase()}__${live.sku.toUpperCase()}`, {
          availableQty: live.availableQty,
          source_area: live.source_area,
          kategori: live.kategori,
          buckets: live.buckets.map((b) => ({ ...b })),
        });
      }

      const targetLocList = plan.targetRacks.map((r) => r.lokasi);
      const taskItems: PutawayTaskItem[] = [];
      let clampedCount = 0;
      let skippedCount = 0;
      let seq = 1;

      for (const item of liveSelectionSummary.checkedItems) {
        const key = `${item.fromLokasi.toUpperCase()}__${item.sku.toUpperCase()}`;
        const liveEntry = liveMap.get(key);
        if (!liveEntry || liveEntry.availableQty <= 0) {
          skippedCount += 1;
          continue;
        }
        const effectiveQty = Math.min(item.recommendedQty, liveEntry.availableQty);
        if (effectiveQty <= 0) {
          skippedCount += 1;
          continue;
        }
        if (effectiveQty < item.recommendedQty) {
          clampedCount += 1;
        }
        liveEntry.availableQty -= effectiveQty;
        const slicedBuckets = consumeBucketsForQty(liveEntry.buckets, effectiveQty);

        taskItems.push({
          id: `put_item_${seq++}_${item.sku}`,
          source_lokasi: item.fromLokasi,
          source_area: liveEntry.source_area || item.fromArea,
          source_buckets: slicedBuckets,
          sku: item.sku,
          nama_produk: item.nama_produk,
          size: item.size,
          kategori: liveEntry.kategori || item.categoryLabel,
          target_zone_label: item.toCategory || item.categoryLabel,
          qty_target: effectiveQty,
          recommended_lokasi: item.toLokasi,
          recommended_reason: item.reasonLabel,
          alternative_lokasis: targetLocList.filter((l) => l !== item.toLokasi).slice(0, 4),
          placements: [],
          qty_placed: 0,
          status: 'PENDING',
        });
      }

      if (taskItems.length === 0) {
        onNotify?.(
          'Stok live pada rak Koli sumber sudah habis atau sudah diklaim Tugas Putaway lain.',
          'warning'
        );
        return;
      }

      const effectiveSources = Array.from(new Set(taskItems.map((it) => it.source_lokasi)));
      const created = await createPutawayTask({
        sourceLocations: effectiveSources,
        items: taskItems,
        createdBy: currentUser,
        safeCapPercent: safeOccupancyPercent,
        catatan: `Replenish rak tujuan: ${targetLocList.join(', ')}`,
      });

      saveActivePutawaySession({
        taskId: created.id,
        task: created,
        activeTargetLoc: '',
        rekapCatatan: created.catatan || '',
        isMinimized: false,
        timestamp: Date.now(),
      });

      broadcastPutawayRealtime('task_created', {
        taskId: created.id,
        actor: currentUser,
        ts: Date.now(),
      });

      const totalTaskPcs = taskItems.reduce((acc, it) => acc + it.qty_target, 0);
      const adjustNote =
        clampedCount > 0 || skippedCount > 0
          ? ` (${clampedCount + skippedCount} item disesuaikan mengikuti stok live)`
          : '';
      onNotify?.(
        `Tugas Putaway ${created.invoice_putaway} dimulai: ${totalTaskPcs} pcs ke ${targetLocList.length} rak tujuan${adjustNote}.`,
        'success'
      );
      onPutawayTaskCreated(created);
    } catch (err: any) {
      onNotify?.(err?.message || 'Gagal membuat Tugas Putaway replenish.', 'error');
    } finally {
      setIsSubmittingPutaway(false);
    }
  };

  const renderItemRow = (item: TargetedReplenishItem, contextMode: 'TARGET' | 'KOLI') => {
    const isChecked = selectedKeys.has(item.key);
    const chosenQty = customQtyByKey[item.key] ?? item.recommendedQty;

    return (
      <div
        key={item.key}
        className={`p-2.5 sm:px-3 rounded-xl border transition-colors ${
          isChecked
            ? 'bg-white dark:bg-[#0E1420] border-slate-200 dark:border-slate-700'
            : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/70 dark:border-slate-800/80 opacity-60'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => toggleItem(item.key)}
            className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
            aria-label={`Pilih ${item.nama_produk} ${item.size}`}
          />

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {contextMode === 'TARGET' ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono font-bold text-[11px] border border-slate-200 dark:border-slate-700">
                    <span>Dari {item.fromLokasi}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-[11px] border border-indigo-200 dark:border-indigo-800">
                    <ArrowRight className="w-3 h-3" />
                    <span>Ke {item.toLokasi}</span>
                  </span>
                )}
                {item.isOverheadOfTarget && (
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-bold">
                    Koli Atas Rak
                  </span>
                )}
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {item.nama_produk}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">
                  {item.size}
                </span>
              </div>

              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  item.urgency === 'KOSONG'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                    : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                }`}
              >
                {item.urgency === 'KOSONG'
                  ? 'Kosong di Rak'
                  : `Tipis · ${item.currentMainRackQty} pcs`}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-mono text-slate-600 dark:text-slate-300">{item.sku}</span>
                {item.existingMainRacks.length > 0 && (
                  <span className="truncate">
                    Stok lain di{' '}
                    <strong className="font-mono text-slate-700 dark:text-slate-300">
                      {item.existingMainRacks.slice(0, 2).join(', ')}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Ambil:</span>
                <NumberInput
                  min={1}
                  max={item.availableInKoliQty}
                  disabled={!isChecked}
                  value={chosenQty}
                  selectOnFocus
                  onValueChange={(val) => {
                    const clamped = Math.max(
                      1,
                      Math.min(item.availableInKoliQty, Math.floor(Number(val) || 1))
                    );
                    setCustomQtyByKey((prev) => ({ ...prev, [item.key]: clamped }));
                  }}
                  className="w-14 px-1.5 py-0.5 text-right text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white disabled:opacity-50"
                />
                <span className="font-mono text-[11px] text-slate-500">
                  / {item.availableInKoliQty} pcs
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const thresholdOptions: Array<{ label: string; threshold: number; zeroOnly: boolean }> = [
    { label: 'Kosong (0)', threshold: 0, zeroOnly: true },
    { label: '≤ 3 pcs', threshold: 3, zeroOnly: false },
    { label: '≤ 5 pcs', threshold: 5, zeroOnly: false },
    { label: '≤ 10 pcs', threshold: 10, zeroOnly: false },
  ];

  const maxSkuOptions: Array<{ label: string; value: number }> = [
    { label: '6 pcs', value: 6 },
    { label: '12 pcs', value: 12 },
    { label: '24 pcs', value: 24 },
    { label: 'Semua', value: 0 },
  ];

  const safeCapOptions = [75, 85, 100];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-5xl max-h-[94dvh] md:max-h-[90vh] bg-white dark:bg-[#131d31] border-t md:border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Mobile Sheet Drag Handle */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center bg-slate-50/80 dark:bg-[#0E1420] shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 md:px-6 md:py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Rekomendasi Replenish dari Koli</span>
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                {plan.targetRacks.length} rak tujuan
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Target rak:</span>
              {plan.targetRacks.slice(0, 8).map((r) => (
                <span
                  key={r.lokasi}
                  className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono font-bold text-[10px]"
                >
                  {r.lokasi} ({r.category})
                </span>
              ))}
              {plan.targetRacks.length > 8 && (
                <span className="font-mono font-bold text-slate-600 dark:text-slate-300">
                  +{plan.targetRacks.length - 8} rak lainnya
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter & Strategy Controls */}
        <div className="px-4 py-3 md:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] space-y-2.5 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {/* Threshold */}
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Prioritas Stok Rak Utama
              </div>
              <div className="flex flex-wrap gap-1">
                {thresholdOptions.map((opt) => {
                  const active =
                    includeZeroOnly === opt.zeroOnly && triggerThreshold === opt.threshold;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        setIncludeZeroOnly(opt.zeroOnly);
                        setTriggerThreshold(opt.threshold);
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Max per SKU */}
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Batas Ambil per SKU
              </div>
              <div className="flex flex-wrap gap-1">
                {maxSkuOptions.map((opt) => {
                  const active = maxPerSku === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setMaxPerSku(opt.value)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Safe Occupancy Cap */}
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Plafon Isi Rak Tujuan
              </div>
              <div className="flex flex-wrap gap-1">
                {safeCapOptions.map((pct) => {
                  const active = safeOccupancyPercent === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSafeOccupancyPercent(pct)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Source & Category */}
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Sumber &amp; Kategori
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setSourceMode((prev) =>
                      prev === 'KOLI_ONLY' ? 'KOLI_AND_TRANSIT' : 'KOLI_ONLY'
                    )
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                    sourceMode === 'KOLI_AND_TRANSIT'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                  title="Klik untuk ikut sertakan atau kecualikan lokasi Transit (X)"
                >
                  {sourceMode === 'KOLI_AND_TRANSIT' ? 'Koli + Transit' : 'Koli Saja'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCategoryMode((prev) => (prev === 'STRICT' ? 'ALL' : 'STRICT'))
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                    categoryMode === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                  title="Klik untuk samakan dengan kategori rak atau tampilkan semua kategori"
                >
                  {categoryMode === 'ALL' ? 'Semua Kategori' : 'Sesuai Kategori'}
                </button>
              </div>
              {onChangeSlowMovingDays && (
                <div className="flex items-center gap-1 pt-1">
                  <span className="text-[10px] font-bold text-slate-500">Slow E/I:</span>
                  {SLOW_MOVING_WINDOW_OPTIONS.map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => onChangeSlowMovingDays(opt.days)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                        slowMovingWindowDays === opt.days
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Summary Strip + View Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {liveSelectionSummary.uniqueSkuCount} SKU ·{' '}
                {liveSelectionSummary.totalPcs.toLocaleString('id-ID')} pcs dipilih
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span>Dari {liveSelectionSummary.sourceKoliCount} rak sumber</span>
              {plan.zeroStockSkusCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800 font-bold">
                  {plan.zeroStockSkusCount} SKU kosong
                </span>
              )}
              {plan.thinStockSkusCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 font-bold">
                  {plan.thinStockSkusCount} SKU tipis
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {plan.items.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleAll}
                  className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  {selectedKeys.size === plan.items.length ? 'Batal Semua' : 'Pilih Semua'}
                </button>
              )}
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewGroupMode('TARGET')}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                    viewGroupMode === 'TARGET'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Per Rak Tujuan
                </button>
                <button
                  type="button"
                  onClick={() => setViewGroupMode('KOLI')}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                    viewGroupMode === 'KOLI'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Per Rak Koli
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {plan.targetRacks.length === 0 ? (
            <div className="py-12 text-center space-y-2 bg-slate-50 dark:bg-[#0E1420] rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Rak Terpilih Tidak Dapat Diisi Replenish
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Pilih rak penyimpanan fisik seperti area Warehouse atau Aksesoris. Rak sumber Koli,
                Transit, Perbaikan, dan Blok F tidak masuk target replenish.
              </p>
            </div>
          ) : plan.items.length === 0 ? (
            <div className="py-10 text-center space-y-3 bg-slate-50 dark:bg-[#0E1420] rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
              <Package className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Belum Ada Barang yang Cocok untuk Kriteria Saat Ini
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                {plan.targetRacks.every((r) => r.beforeFreeSpace <= 0)
                  ? `Semua rak tujuan sudah mencapai batas isi ${safeOccupancyPercent}%. Naikkan plafon isi ke 85% atau 100% jika masih ingin menambah stok.`
                  : `Di ${sourceMode === 'KOLI_ONLY' ? 'Koli (R/V/Z)' : 'Koli & Transit'} tidak ditemukan produk ${
                      categoryMode === 'STRICT' ? 'berkategori sama ' : ''
                    }yang stok rak utamanya ${
                      includeZeroOnly ? '0 pcs' : `≤ ${triggerThreshold} pcs`
                    }.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {categoryMode === 'STRICT' && (
                  <button
                    type="button"
                    onClick={() => setCategoryMode('ALL')}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    Tampilkan Semua Kategori
                  </button>
                )}
                {(includeZeroOnly || triggerThreshold < 10) && (
                  <button
                    type="button"
                    onClick={() => {
                      setIncludeZeroOnly(false);
                      setTriggerThreshold(10);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    Naikkan Batas Tipis ke ≤ 10 pcs
                  </button>
                )}
                {sourceMode === 'KOLI_ONLY' && (
                  <button
                    type="button"
                    onClick={() => setSourceMode('KOLI_AND_TRANSIT')}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    Sertakan Transit (X)
                  </button>
                )}
                {plan.targetRacks.every((r) => r.beforeFreeSpace <= 0) && safeOccupancyPercent < 100 && (
                  <button
                    type="button"
                    onClick={() => setSafeOccupancyPercent(100)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    Izinkan Plafon 100%
                  </button>
                )}
              </div>
            </div>
          ) : viewGroupMode === 'TARGET' ? (
            <div className="space-y-3">
              {plan.targetRacks.map((rack) => {
                const selectedIncoming = liveSelectionSummary.incomingByRack.get(rack.lokasi.toUpperCase()) || 0;
                const liveProjectedQty = rack.currentQty + rack.reservedDestQty + selectedIncoming;
                const liveProjectedPct =
                  rack.maxCapacity > 0 ? Math.round((liveProjectedQty / rack.maxCapacity) * 100) : 0;

                return (
                  <div
                    key={rack.lokasi}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0E1420]/60 overflow-hidden"
                  >
                    <div className="px-3.5 py-2.5 bg-white dark:bg-[#161F30] border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                          {rack.lokasi}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {rack.area} · {rack.category}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5 text-xs">
                        <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                          {rack.currentQty} → {liveProjectedQty}/{rack.maxCapacity} pcs ({liveProjectedPct}%)
                        </span>
                        {selectedIncoming > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 font-mono font-bold text-[11px]">
                            +{selectedIncoming} pcs
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="h-1 w-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full origin-left transition-transform duration-200 ${
                          liveProjectedPct > 100
                            ? 'bg-rose-600'
                            : liveProjectedPct >= 80
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{ transform: `scaleX(${Math.min(1, liveProjectedPct / 100)})` }}
                      />
                    </div>

                    <div className="p-2.5 space-y-1.5">
                      {rack.items.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                          {rack.unfilledReason || 'Tidak ada item untuk rak ini.'}
                        </div>
                      ) : (
                        rack.items.map((item) => renderItemRow(item, 'TARGET'))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {koliGroupedItems.map((grp) => (
                <div
                  key={grp.fromLokasi}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0E1420]/60 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-white dark:bg-[#161F30] border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Boxes className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                        {grp.fromLokasi}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {grp.fromArea} · {grp.items.length} baris
                      </span>
                    </div>
                    <span className="font-mono font-bold text-xs text-indigo-700 dark:text-indigo-300">
                      Ambil {grp.totalSelectedPcs} pcs
                    </span>
                  </div>
                  <div className="p-2.5 space-y-1.5">
                    {grp.items.map((item) => renderItemRow(item, 'KOLI'))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 md:px-6 md:py-3.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">
            Prioritas otomatis: SKU kosong di rak utama didahulukan, serian ukuran disatukan ke rak yang sama.
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-xl cursor-pointer"
            >
              Tutup
            </button>

            {canUsePutaway ? (
              <>
                <button
                  type="button"
                  disabled={liveSelectionSummary.checkedItems.length === 0 || isSubmittingPutaway}
                  onClick={handleApplyToChecklist}
                  className="px-3.5 py-2 text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>Masuk Daftar Tugas Picker</span>
                </button>
                <button
                  type="button"
                  disabled={liveSelectionSummary.checkedItems.length === 0 || isSubmittingPutaway}
                  onClick={handleStartPutawayTask}
                  className="px-4 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
                >
                  {isSubmittingPutaway ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isSubmittingPutaway
                      ? 'Menyiapkan Tugas...'
                      : `Mulai Tugas Putaway (${liveSelectionSummary.totalPcs} pcs)`}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={liveSelectionSummary.checkedItems.length === 0}
                onClick={handleApplyToChecklist}
                className="px-4 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Masuk Daftar Tugas Picker ({liveSelectionSummary.totalPcs} pcs)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
