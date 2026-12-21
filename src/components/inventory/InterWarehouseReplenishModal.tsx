import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Loader2,
  Package,
  Printer,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { NumberInput } from '../common/NumberInput';
import { partialSearchMatch } from '../../utils/sortUtils';
import {
  DEFAULT_WAREHOUSE_BUILDINGS,
  detectPrimaryAndSupportBuildings,
  generateInterWarehouseTransferPlan,
  type ComputedRackSlot,
  type EnrichedCatalogEntry,
  type InterWarehouseDirection,
  type InterWarehousePullSupportFilter,
  type InterWarehousePullTargetMode,
  type InterWarehouseReplenishSourceMode,
  type InterWarehouseTransferItem,
  type RackCapacityConfig,
  type SimulationMove,
  type SlowMovingWindowDays,
  type SkuVelocityInfo,
  type WarehouseBuilding,
} from '../../services/rackCapacityService';
import { SLOW_MOVING_WINDOW_OPTIONS } from '../../services/skuVelocityService';
import {
  buildTransferWhatsAppMessage,
  createInterWarehousePickingTaskAndMeta,
  printTransferPickingSuratJalanA4,
  type TransferPickingMetaRecord,
} from '../../services/interWarehouseTransferService';

export interface InterWarehouseReplenishModalProps {
  isOpen: boolean;
  initialDirection: InterWarehouseDirection;
  allSlots: ComputedRackSlot[];
  config: RackCapacityConfig;
  catalogMap: Map<string, EnrichedCatalogEntry>;
  simulationMoves: SimulationMove[];
  reservedSourceQtyMap: Map<string, number>;
  reservedDestQtyMap: Map<string, number>;
  overheadKoliByTargetRack?: Map<string, string[]>;
  velocityMap?: Map<string, SkuVelocityInfo> | null;
  slowMovingWindowDays?: SlowMovingWindowDays;
  onChangeSlowMovingDays?: (days: SlowMovingWindowDays) => void;
  currentUser: string;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onPickingTaskCreated?: (record: TransferPickingMetaRecord) => void;
}

export const InterWarehouseReplenishModal: React.FC<InterWarehouseReplenishModalProps> = ({
  isOpen,
  initialDirection,
  allSlots,
  config,
  catalogMap,
  simulationMoves,
  reservedSourceQtyMap,
  reservedDestQtyMap,
  overheadKoliByTargetRack,
  velocityMap,
  slowMovingWindowDays = 60,
  onChangeSlowMovingDays,
  currentUser,
  onClose,
  onNotify,
  onPickingTaskCreated,
}) => {
  const buildings = useMemo<WarehouseBuilding[]>(
    () =>
      config.buildings && config.buildings.length > 0
        ? config.buildings
        : DEFAULT_WAREHOUSE_BUILDINGS,
    [config.buildings]
  );

  const detectedPair = useMemo(
    () => detectPrimaryAndSupportBuildings(buildings),
    [buildings]
  );

  const [direction, setDirection] = useState<InterWarehouseDirection>(initialDirection);
  const [mainBuildingId, setMainBuildingId] = useState<string>(detectedPair.mainBuildingId);
  const [supportBuildingId, setSupportBuildingId] = useState<string>(detectedPair.supportBuildingId);

  // Replenish params (WH 2 -> WH 1)
  const [mainLowThreshold, setMainLowThreshold] = useState<number>(
    Math.max(0, Number(config.refillTriggerThreshold) || 3)
  );
  const [onlyZeroInMain, setOnlyZeroInMain] = useState<boolean>(false);
  const [supportAbundantThreshold, setSupportAbundantThreshold] = useState<number>(6);
  const [replenishMaxPerSku, setReplenishMaxPerSku] = useState<number>(
    Math.max(0, Number(config.refillMaxPerSkuAbcd) || 12)
  );
  const [replenishSourceMode, setReplenishSourceMode] =
    useState<InterWarehouseReplenishSourceMode>('ALL_SUPPORT');
  const [includeTransitInSupport, setIncludeTransitInSupport] = useState<boolean>(false);
  const [keepSupportRackBuffer, setKeepSupportRackBuffer] = useState<number>(2);

  // Pull params (WH 1 -> WH 2)
  const [mainExcessThreshold, setMainExcessThreshold] = useState<number>(
    Math.max(10, Number(config.evacuationRule?.minStockThreshold) || 15)
  );
  const [mainKeepBuffer, setMainKeepBuffer] = useState<number>(
    Math.max(2, Number(config.evacuationRule?.mandatoryPickingBuffer) || 6)
  );
  const [supportLowThreshold, setSupportLowThreshold] = useState<number>(3);
  const [pullSupportFilter, setPullSupportFilter] =
    useState<InterWarehousePullSupportFilter>('PRIORITIZE_LOW');
  const [includeOverloadRacks, setIncludeOverloadRacks] = useState<boolean>(true);
  const [pullEvacuatePercent, setPullEvacuatePercent] = useState<number>(
    Math.max(20, Math.min(100, Number(config.evacuationRule?.evacuatePercent) || 60))
  );
  const [pullTargetMode, setPullTargetMode] =
    useState<InterWarehousePullTargetMode>('AUTO_BALANCED');

  // Shared
  const [safeOccupancyPercent, setSafeOccupancyPercent] = useState<number>(
    Math.max(50, Math.min(100, Number(config.safeOccupancyCapPercent) || 85))
  );
  const [maxItemsLimit, setMaxItemsLimit] = useState<number>(80);
  const [showFiltersMobile, setShowFiltersMobile] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'ROUTE' | 'LIST' | 'TARGET'>('ROUTE');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [customQtyByKey, setCustomQtyByKey] = useState<Record<string, number>>({});
  const [customTargetByKey, setCustomTargetByKey] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [createdRecord, setCreatedRecord] = useState<TransferPickingMetaRecord | null>(null);
  const [copiedWa, setCopiedWa] = useState<boolean>(false);

  // Sync direction & reset transient state when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setDirection(initialDirection);
    setMainBuildingId(detectedPair.mainBuildingId);
    setSupportBuildingId(detectedPair.supportBuildingId);
    setCreatedRecord(null);
    setSearchQuery('');
    setNote('');
    setShowFiltersMobile(false);
    setCopiedWa(false);
  }, [isOpen, initialDirection, detectedPair.mainBuildingId, detectedPair.supportBuildingId]);

  const mainBuilding = useMemo(
    () => buildings.find((b) => b.id === mainBuildingId) || buildings[0],
    [buildings, mainBuildingId]
  );
  const supportBuilding = useMemo(
    () => buildings.find((b) => b.id === supportBuildingId) || buildings[buildings.length - 1],
    [buildings, supportBuildingId]
  );
  const mainLabel = mainBuilding?.shortName || 'Warehouse 1';
  const supportLabel = supportBuilding?.shortName || 'Warehouse 2';
  const isReplenishMode =
    direction === 'REPLENISH_TO_MAIN' || direction === 'REPLENISH_KOLI_TO_WH2';
  const fromWhName =
    direction === 'REPLENISH_TO_MAIN'
      ? supportLabel
      : direction === 'REPLENISH_KOLI_TO_WH2'
      ? 'Koli Aktif'
      : direction === 'PULL_FROM_MAIN'
      ? mainLabel
      : supportLabel;
  const toWhName =
    direction === 'REPLENISH_TO_MAIN'
      ? mainLabel
      : direction === 'REPLENISH_KOLI_TO_WH2'
      ? supportLabel
      : direction === 'PULL_FROM_MAIN'
      ? supportLabel
      : 'Koli Aktif';
  const srcColLabel =
    direction === 'REPLENISH_KOLI_TO_WH2'
      ? 'Koli'
      : direction === 'PULL_WH2_TO_KOLI'
      ? supportLabel
      : mainLabel;
  const dstColLabel =
    direction === 'REPLENISH_KOLI_TO_WH2'
      ? supportLabel
      : direction === 'PULL_WH2_TO_KOLI'
      ? 'Koli'
      : supportLabel;

  // Compute plan strictly in memory (0 byte egress, guarded by isOpen)
  const plan = useMemo(() => {
    if (!isOpen) return null;
    return generateInterWarehouseTransferPlan({
      direction,
      mainBuildingId,
      supportBuildingId,
      allSlots,
      catalogMap,
      existingMoves: simulationMoves,
      reservedSourceQtyMap,
      reservedDestQtyMap,
      overheadKoliByTargetRack,
      safeOccupancyPercent,
      maxItems: maxItemsLimit,
      keepCompleteSizeRuns: true,
      mainLowThreshold,
      onlyZeroInMain,
      supportAbundantThreshold,
      replenishMaxPerSku,
      replenishSourceMode,
      includeTransitInSupport,
      keepSupportRackBuffer,
      mainExcessThreshold,
      mainKeepBuffer,
      supportLowThreshold,
      pullSupportFilter,
      includeOverloadRacks,
      pullEvacuatePercent,
      pullTargetMode,
      velocityMap,
      slowMovingWindowDays,
    });
  }, [
    isOpen,
    direction,
    mainBuildingId,
    supportBuildingId,
    allSlots,
    catalogMap,
    simulationMoves,
    reservedSourceQtyMap,
    reservedDestQtyMap,
    overheadKoliByTargetRack,
    safeOccupancyPercent,
    maxItemsLimit,
    mainLowThreshold,
    onlyZeroInMain,
    supportAbundantThreshold,
    replenishMaxPerSku,
    replenishSourceMode,
    includeTransitInSupport,
    keepSupportRackBuffer,
    mainExcessThreshold,
    mainKeepBuffer,
    supportLowThreshold,
    pullSupportFilter,
    includeOverloadRacks,
    pullEvacuatePercent,
    pullTargetMode,
    velocityMap,
    slowMovingWindowDays,
  ]);

  // Reset checklist & editable values whenever computed items change
  useEffect(() => {
    if (!isOpen || !plan) return;
    const keys = new Set<string>();
    const qtyInit: Record<string, number> = {};
    const targetInit: Record<string, string> = {};
    for (const it of plan.items) {
      keys.add(it.key);
      qtyInit[it.key] = it.recommendedQty;
      targetInit[it.key] = it.toLokasi;
    }
    setSelectedKeys(keys);
    setCustomQtyByKey(qtyInit);
    setCustomTargetByKey(targetInit);
  }, [isOpen, plan]);

  const visibleItems = useMemo(() => {
    if (!isOpen || !plan) return [];
    const q = searchQuery.trim();
    if (!q) return plan.items;
    return plan.items.filter((it) => {
      const dest = customTargetByKey[it.key] || it.toLokasi;
      return partialSearchMatch(
        q,
        it.sku,
        it.nama_produk,
        it.size,
        it.fromLokasi,
        dest,
        it.categoryLabel
      );
    });
  }, [isOpen, plan, searchQuery, customTargetByKey]);

  const selectionSummary = useMemo(() => {
    if (!isOpen || !plan) {
      return {
        checkedItems: [] as InterWarehouseTransferItem[],
        totalPcs: 0,
        uniqueSkus: 0,
        sourceRackCount: 0,
        targetRackCount: 0,
      };
    }
    const checkedItems: InterWarehouseTransferItem[] = [];
    const skuSet = new Set<string>();
    const srcSet = new Set<string>();
    const dstSet = new Set<string>();
    let totalPcs = 0;

    for (const it of plan.items) {
      if (!selectedKeys.has(it.key)) continue;
      const rawQ = customQtyByKey[it.key] ?? it.recommendedQty;
      const qty = Math.max(0, Math.min(it.sourceLocAvailableQty, Math.floor(Number(rawQ) || 0)));
      if (qty <= 0) continue;
      const dest = (customTargetByKey[it.key] || it.toLokasi).trim().toUpperCase();
      checkedItems.push({ ...it, recommendedQty: qty, toLokasi: dest });
      skuSet.add(it.sku);
      srcSet.add(it.fromLokasi.toUpperCase());
      dstSet.add(dest);
      totalPcs += qty;
    }

    return {
      checkedItems,
      totalPcs,
      uniqueSkus: skuSet.size,
      sourceRackCount: srcSet.size,
      targetRackCount: dstSet.size,
    };
  }, [isOpen, plan, selectedKeys, customQtyByKey, customTargetByKey]);

  const groupedItems = useMemo(() => {
    if (!isOpen || viewMode === 'LIST') return [];
    const map = new Map<
      string,
      { key: string; header: string; sub: string; items: InterWarehouseTransferItem[]; pcs: number }
    >();
    for (const it of visibleItems) {
      const dest = customTargetByKey[it.key] || it.toLokasi;
      const gKey = viewMode === 'ROUTE' ? `${it.fromLokasi}__${dest}` : dest;
      let grp = map.get(gKey);
      if (!grp) {
        grp = {
          key: gKey,
          header: viewMode === 'ROUTE' ? `${it.fromLokasi} → ${dest}` : `Tujuan ${dest}`,
          sub: viewMode === 'ROUTE' ? `${it.fromArea} → ${it.toArea}` : `${it.toArea} · ${it.toCategory}`,
          items: [],
          pcs: 0,
        };
        map.set(gKey, grp);
      }
      grp.items.push(it);
      if (selectedKeys.has(it.key)) {
        const q = customQtyByKey[it.key] ?? it.recommendedQty;
        grp.pcs += Math.max(0, Math.min(it.sourceLocAvailableQty, Math.floor(Number(q) || 0)));
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.header.localeCompare(b.header, undefined, { numeric: true })
    );
  }, [isOpen, viewMode, visibleItems, customTargetByKey, selectedKeys, customQtyByKey]);

  if (!isOpen || !plan) return null;

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleAllVisible = () => {
    const allVisSelected =
      visibleItems.length > 0 && visibleItems.every((i) => selectedKeys.has(i.key));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const it of visibleItems) {
        if (allVisSelected) next.delete(it.key);
        else next.add(it.key);
      }
      return next;
    });
  };

  const handleCopyDraftWa = async () => {
    const targetRec: TransferPickingMetaRecord = createdRecord || {
      no_sj:
        direction === 'REPLENISH_TO_MAIN'
          ? 'DRAFT-RPL'
          : direction === 'REPLENISH_KOLI_TO_WH2'
          ? 'DRAFT-RP2'
          : direction === 'PULL_FROM_MAIN'
          ? 'DRAFT-TRK'
          : 'DRAFT-TK2',
      invoice_picking: '',
      direction,
      fromBuildingName: fromWhName,
      toBuildingName: toWhName,
      title: isReplenishMode
        ? `Replenish ${fromWhName} → ${toWhName}`
        : `Tarik ${fromWhName} → ${toWhName}`,
      createdBy: currentUser,
      createdAt: new Date().toISOString(),
      note: note.trim() || undefined,
      items: selectionSummary.checkedItems.map((it) => ({
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        fromLokasi: it.fromLokasi,
        toLokasi: it.toLokasi,
        qty: it.recommendedQty,
        reason: it.reasonLabel,
      })),
    };
    if (targetRec.items.length === 0) {
      onNotify?.('Pilih minimal 1 produk terlebih dahulu.', 'warning');
      return;
    }
    try {
      await navigator.clipboard.writeText(buildTransferWhatsAppMessage(targetRec));
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2000);
      onNotify?.('Teks picking list WhatsApp berhasil disalin.', 'success');
    } catch {
      onNotify?.('Gagal menyalin teks ke clipboard.', 'error');
    }
  };

  const handleCreateTaskAndPrint = async () => {
    if (selectionSummary.checkedItems.length === 0) {
      onNotify?.('Pilih minimal 1 produk untuk membuat Tugas Picking & SJ A4.', 'warning');
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await createInterWarehousePickingTaskAndMeta({
        direction,
        fromBuildingName: fromWhName,
        toBuildingName: toWhName,
        createdBy: currentUser,
        note: note.trim() || undefined,
        items: selectionSummary.checkedItems.map((it) => ({
          sku: it.sku,
          nama_produk: it.nama_produk,
          size: it.size,
          fromLokasi: it.fromLokasi,
          toLokasi: it.toLokasi,
          qty: it.recommendedQty,
          reason: it.reasonLabel,
        })),
      });
      setCreatedRecord(result.metaRecord);
      onPickingTaskCreated?.(result.metaRecord);
      onNotify?.(
        `Tugas Picking ${result.noSj} (${selectionSummary.totalPcs} pcs) berhasil dibuat & siap dicetak A4.`,
        'success'
      );
      await printTransferPickingSuratJalanA4(result.metaRecord);
    } catch (err: any) {
      onNotify?.(err?.message || 'Gagal membuat Tugas Picking antar gudang.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenPickingTasksPage = () => {
    onClose();
    window.dispatchEvent(
      new CustomEvent('wms_navigate_page', {
        detail: { page: 'picking_tasks', subTab: 'picking_tasks' },
      })
    );
  };

  const renderItemRow = (it: InterWarehouseTransferItem) => {
    const isChecked = selectedKeys.has(it.key);
    const chosenQty = customQtyByKey[it.key] ?? it.recommendedQty;
    const chosenTarget = customTargetByKey[it.key] || it.toLokasi;
    const badgeCls =
      it.urgency === 'KRITIS_KOSONG'
        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
        : it.urgency === 'OVERLOAD_SUMBER'
        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
        : it.urgency === 'TIPIS'
        ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
        : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
    const badgeText =
      it.urgency === 'KRITIS_KOSONG'
        ? `Kosong ${dstColLabel}`
        : it.urgency === 'TIPIS'
        ? `Tipis ${dstColLabel}`
        : it.urgency === 'OVERLOAD_SUMBER'
        ? it.reasonLabel.includes('non-aktif')
          ? 'Non-Aktif'
          : 'Rak Overload'
        : `Berlebih ${srcColLabel}`;

    const firstQty = isReplenishMode ? it.targetWhTotalQty : it.sourceWhTotalQty;
    const secondQty = isReplenishMode ? it.sourceWhTotalQty : it.targetWhTotalQty;
    const firstLabel = isReplenishMode
      ? direction === 'REPLENISH_KOLI_TO_WH2'
        ? supportLabel
        : mainLabel
      : direction === 'PULL_WH2_TO_KOLI'
      ? supportLabel
      : mainLabel;
    const secondLabel = isReplenishMode
      ? direction === 'REPLENISH_KOLI_TO_WH2'
        ? 'Koli'
        : supportLabel
      : direction === 'PULL_WH2_TO_KOLI'
      ? 'Koli'
      : supportLabel;

    return (
      <div
        key={it.key}
        className={`p-2.5 sm:px-3 rounded-xl border transition-colors ${
          isChecked
            ? 'bg-white dark:bg-[#0E1420] border-slate-200 dark:border-slate-700'
            : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200/70 dark:border-slate-800 opacity-55'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => toggleKey(it.key)}
            className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
            aria-label={`Pilih ${it.nama_produk} ${it.size}`}
          />

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-900 dark:text-white break-words">
                    {it.nama_produk}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300 shrink-0">
                    {it.size}
                  </span>
                  {it.isOverheadOfTarget && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                      Koli Atas Rak
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono text-slate-600 dark:text-slate-300">{it.sku}</span>
                  <span>
                    {firstLabel}:{' '}
                    <strong
                      className={`font-mono tabular-nums ${
                        firstQty === 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {firstQty} pcs
                    </strong>
                  </span>
                  <span>
                    {secondLabel}:{' '}
                    <strong
                      className={`font-mono tabular-nums ${
                        secondQty === 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {secondQty} pcs
                    </strong>
                  </span>
                </div>
              </div>

              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${badgeCls}`}>
                {badgeText}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/70">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-800 dark:text-slate-200">
                  {it.fromLokasi}
                </span>
                <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                <select
                  value={chosenTarget}
                  disabled={!isChecked}
                  onChange={(e) =>
                    setCustomTargetByKey((prev) => ({ ...prev, [it.key]: e.target.value }))
                  }
                  className="px-1.5 py-0.5 rounded bg-indigo-50/70 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 font-mono font-bold text-[11px] text-indigo-800 dark:text-indigo-200 disabled:opacity-50 cursor-pointer"
                  aria-label={`Rak tujuan untuk ${it.sku}`}
                >
                  {!plan.availableTargetRacks.some((r) => r.lokasi === it.toLokasi) && (
                    <option value={it.toLokasi}>{it.toLokasi}</option>
                  )}
                  {plan.availableTargetRacks.slice(0, 120).map((r) => (
                    <option key={r.lokasi} value={r.lokasi}>
                      {r.lokasi} ({r.category}, sisa {r.freeSpace})
                    </option>
                  ))}
                </select>
                {it.matchedExistingTargetRack && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold hidden sm:inline">
                    Satukan rak
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] text-slate-500">Qty:</span>
                <NumberInput
                  min={1}
                  max={it.sourceLocAvailableQty}
                  disabled={!isChecked}
                  value={chosenQty}
                  selectOnFocus
                  onValueChange={(val) => {
                    const clamped = Math.max(
                      1,
                      Math.min(it.sourceLocAvailableQty, Math.floor(Number(val) || 1))
                    );
                    setCustomQtyByKey((prev) => ({ ...prev, [it.key]: clamped }));
                  }}
                  className="w-14 px-1.5 py-0.5 text-right text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white disabled:opacity-50"
                />
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  / {it.sourceLocAvailableQty}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-5xl max-h-[94dvh] md:max-h-[90vh] bg-white dark:bg-[#131d31] border-t md:border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Mobile Handle */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center bg-slate-50/80 dark:bg-[#0E1420] shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 md:px-6 md:py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Replenish &amp; Tarik Stok Antar Gudang</span>
              </h2>
            </div>

            {/* Direction Switcher */}
            {!createdRecord && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 max-w-full overflow-x-auto no-scrollbar gap-0.5">
                  <button
                    type="button"
                    onClick={() => setDirection('REPLENISH_TO_MAIN')}
                    className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      direction === 'REPLENISH_TO_MAIN'
                        ? 'bg-white dark:bg-[#131d31] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Replenish {mainLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection('REPLENISH_KOLI_TO_WH2')}
                    className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      direction === 'REPLENISH_KOLI_TO_WH2'
                        ? 'bg-white dark:bg-[#131d31] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Koli → {supportLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection('PULL_FROM_MAIN')}
                    className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      direction === 'PULL_FROM_MAIN'
                        ? 'bg-white dark:bg-[#131d31] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Tarik {mainLabel} → {supportLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection('PULL_WH2_TO_KOLI')}
                    className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      direction === 'PULL_WH2_TO_KOLI'
                        ? 'bg-white dark:bg-[#131d31] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Tarik {supportLabel} → Koli
                  </button>
                </div>

                {buildings.length > 2 && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span>Utama:</span>
                    <select
                      value={mainBuildingId}
                      onChange={(e) => setMainBuildingId(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-[11px] cursor-pointer"
                    >
                      {buildings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.shortName}
                        </option>
                      ))}
                    </select>
                    <span>Pendukung:</span>
                    <select
                      value={supportBuildingId}
                      onChange={(e) => setSupportBuildingId(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-[11px] cursor-pointer"
                    >
                      {buildings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.shortName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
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

        {/* SUCCESS CONFIRMATION STATE */}
        {createdRecord ? (
          <div className="p-6 sm:p-8 flex-1 overflow-y-auto flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-md">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Tugas Picking Berhasil Dibuat
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Dokumen sudah terdaftar di antrean Tugas Picking aplikasi dan siap dicetak sebagai Surat Jalan A4 lengkap QR <span className="font-mono font-bold">#OUT {createdRecord.invoice_picking}</span>.
              </p>
            </div>

            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1420] p-4 text-left space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">No. Surat Jalan</span>
                <span className="font-mono font-black text-slate-900 dark:text-white">
                  {createdRecord.no_sj}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Invoice Picking</span>
                <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                  {createdRecord.invoice_picking}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Rute Gedung</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {createdRecord.fromBuildingName} → {createdRecord.toBuildingName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Total Barang</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                  {new Set(createdRecord.items.map((i) => i.sku)).size} SKU ·{' '}
                  {createdRecord.items.reduce((s, i) => s + i.qty, 0)} pcs
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => printTransferPickingSuratJalanA4(createdRecord)}
                className="px-4 py-2.5 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak SJ Picking A4 (QR)</span>
              </button>
              <button
                type="button"
                onClick={handleCopyDraftWa}
                className="px-3.5 py-2.5 text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                {copiedWa ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedWa ? 'Tersalin' : 'Salin Teks WA'}</span>
              </button>
              <button
                type="button"
                onClick={handleOpenPickingTasksPage}
                className="px-3.5 py-2.5 text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Buka Tugas Picking</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Filters & Variables */}
            <div className="px-4 py-3 md:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] space-y-2.5 shrink-0">
              {/* Mobile collapsible toggle for variables */}
              <div className="flex sm:hidden items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowFiltersMobile((v) => !v)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{showFiltersMobile ? 'Sembunyikan Variabel' : 'Atur Variabel'}</span>
                </button>
                <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {selectionSummary.uniqueSkus} SKU · {selectionSummary.totalPcs} pcs
                </span>
              </div>

              <div className={`${showFiltersMobile ? 'block' : 'hidden'} sm:block`}>
                {isReplenishMode ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Kurang/Kosong di {toWhName}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: '0 (Kosong)', val: 0, zero: true },
                          { label: '≤ 2', val: 2, zero: false },
                          { label: '≤ 3', val: 3, zero: false },
                          { label: '≤ 5', val: 5, zero: false },
                          { label: '≤ 10', val: 10, zero: false },
                        ].map((o) => {
                          const act = onlyZeroInMain === o.zero && mainLowThreshold === o.val;
                          return (
                            <button
                              key={o.label}
                              type="button"
                              onClick={() => {
                                setOnlyZeroInMain(o.zero);
                                setMainLowThreshold(o.val);
                              }}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                act
                                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                  : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Melimpah di {fromWhName}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[3, 6, 10, 15].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setSupportAbundantThreshold(val)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                              supportAbundantThreshold === val
                                ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            ≥ {val}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">Maks Ambil / SKU</div>
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: '6', val: 6 },
                          { label: '12', val: 12 },
                          { label: '20', val: 20 },
                          { label: 'Semua', val: 0 },
                        ].map((o) => (
                          <button
                            key={o.label}
                            type="button"
                            onClick={() => setReplenishMaxPerSku(o.val)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                              replenishMaxPerSku === o.val
                                ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Sumber Stok {fromWhName}
                      </div>
                      {direction === 'REPLENISH_KOLI_TO_WH2' ? (
                        <div className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          Koli Aktif (R/V/Z/X &amp; K+Rak)
                        </div>
                      ) : (
                        <select
                          value={replenishSourceMode}
                          onChange={(e) =>
                            setReplenishSourceMode(e.target.value as InterWarehouseReplenishSourceMode)
                          }
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <option value="ALL_SUPPORT">Semua (Koli dulu, lalu Rak)</option>
                          <option value="KOLI_ONLY">Hanya Koli (R/V/Z/X/K+Rak)</option>
                          <option value="MAIN_RACKS_ONLY">Hanya Rak ({supportLabel})</option>
                        </select>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Plafon {toWhName}{direction === 'REPLENISH_TO_MAIN' ? ` & Sisa Rak ${supportLabel}` : ''}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={safeOccupancyPercent}
                          onChange={(e) => setSafeOccupancyPercent(Number(e.target.value))}
                          className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <option value={75}>Plafon 75%</option>
                          <option value={85}>Plafon 85%</option>
                          <option value={100}>Plafon 100%</option>
                        </select>
                        {direction === 'REPLENISH_TO_MAIN' && (
                          <select
                            value={keepSupportRackBuffer}
                            onChange={(e) => setKeepSupportRackBuffer(Number(e.target.value))}
                            className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                            title="Sisakan pcs di rak WH 2 agar tidak kosong"
                          >
                            <option value={0}>Sisa 0</option>
                            <option value={2}>Sisa 2</option>
                            <option value={4}>Sisa 4</option>
                          </select>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Berlebih di {mainLabel}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[10, 15, 20, 30].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setMainExcessThreshold(val)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                              mainExcessThreshold === val
                                ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            ≥ {val}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Sisa Aman di {mainLabel}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[3, 5, 6, 10, 15].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setMainKeepBuffer(val)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                              mainKeepBuffer === val
                                ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Kondisi {supportLabel}
                      </div>
                      <select
                        value={pullSupportFilter}
                        onChange={(e) =>
                          setPullSupportFilter(e.target.value as InterWarehousePullSupportFilter)
                        }
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <option value="PRIORITIZE_LOW">Utamakan kosong/tipis di {supportLabel}</option>
                        <option value="ONLY_LOW">Hanya yang kosong/tipis (≤ {supportLowThreshold})</option>
                        <option value="ALL_ABUNDANT">Semua berlebih di {mainLabel}</option>
                      </select>
                      {pullSupportFilter !== 'ALL_ABUNDANT' && (
                        <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500">
                          <span>Batas tipis:</span>
                          {[0, 3, 5].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setSupportLowThreshold(val)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                                supportLowThreshold === val
                                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {val === 0 ? '0' : `≤${val}`}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Target Rak {supportLabel}
                      </div>
                      <select
                        value={pullTargetMode}
                        onChange={(e) =>
                          setPullTargetMode(e.target.value as InterWarehousePullTargetMode)
                        }
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <option value="AUTO_BALANCED">Otomatis (Rak + Koli)</option>
                        <option value="PREFER_KOLI">Utamakan Koli (R/V/Z/KF/KG/KH)</option>
                        <option value="PREFER_RACKS">Utamakan Rak (F/G/H)</option>
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-600 dark:text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeOverloadRacks}
                          onChange={(e) => setIncludeOverloadRacks(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Ikutkan rak {mainLabel} overload</span>
                      </label>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10.5px] font-bold text-slate-500">
                        Porsi Tarik &amp; Plafon {supportLabel}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={pullEvacuatePercent}
                          onChange={(e) => setPullEvacuatePercent(Number(e.target.value))}
                          className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <option value={40}>Tarik 40%</option>
                          <option value={60}>Tarik 60%</option>
                          <option value={80}>Tarik 80%</option>
                          <option value={100}>Maks (100%)</option>
                        </select>
                        <select
                          value={safeOccupancyPercent}
                          onChange={(e) => setSafeOccupancyPercent(Number(e.target.value))}
                          className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <option value={75}>Plafon 75%</option>
                          <option value={85}>Plafon 85%</option>
                          <option value={100}>Plafon 100%</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {onChangeSlowMovingDays && (
                  <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">
                      Aturan aktif: <strong>A/H</strong> Dress·Set·Jumpsuit · <strong>B/G</strong> Bottom · <strong>C/F</strong> Top · <strong>D→E→I→Koli</strong> Sale/Special (di WH 2 langsung Koli) · <strong>E/I</strong> Slow Moving ({slowMovingWindowDays} hr, kecuali produk baru)
                    </span>
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <span className="font-bold text-slate-500">Slow E/I:</span>
                      {SLOW_MOVING_WINDOW_OPTIONS.map((opt) => (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => onChangeSlowMovingDays(opt.days)}
                          className={`px-2 py-0.5 rounded-lg text-[10.5px] font-mono font-bold border cursor-pointer ${
                            slowMovingWindowDays === opt.days
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                              : 'bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Search, Summary & View Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari SKU, nama, size, atau rak..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                    <strong className="text-slate-900 dark:text-white">
                      {selectionSummary.uniqueSkus} SKU · {selectionSummary.totalPcs} pcs
                    </strong>
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <span>
                      {selectionSummary.sourceRackCount} asal → {selectionSummary.targetRackCount} tujuan
                    </span>
                    {plan.criticalEmptyCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-bold font-sans">
                        {plan.criticalEmptyCount} kosong
                      </span>
                    )}
                    {plan.overloadSourceCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-bold font-sans">
                        {plan.overloadSourceCount} overload
                      </span>
                    )}
                  </div>

                  <select
                    value={maxItemsLimit}
                    onChange={(e) => setMaxItemsLimit(Number(e.target.value))}
                    className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                    title="Batas jumlah SKU (serian S/M/L/XL 1 model tetap dijaga utuh)"
                    aria-label="Batas jumlah SKU"
                  >
                    <option value={80}>~80 SKU (Serian Utuh)</option>
                    <option value={150}>~150 SKU (Serian Utuh)</option>
                    <option value={0}>Semua SKU</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {visibleItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleAllVisible}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {visibleItems.every((i) => selectedKeys.has(i.key))
                        ? 'Batal Semua'
                        : 'Pilih Semua'}
                    </button>
                  )}
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5">
                    {(
                      [
                        { id: 'ROUTE', label: 'Per Rute' },
                        { id: 'TARGET', label: 'Per Tujuan' },
                        { id: 'LIST', label: 'Daftar' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setViewMode(m.id)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                          viewMode === m.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Body List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
              {mainBuildingId === supportBuildingId ? (
                <div className="py-12 text-center space-y-2 bg-slate-50 dark:bg-[#0E1420] rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
                  <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
                  <div className="text-sm font-bold text-slate-800 dark:text-white">
                    Pilih Dua Gedung yang Berbeda
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Gedung utama dan gedung pendukung harus berbeda agar rekomendasi replenish maupun tarik dapat dihitung.
                  </p>
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="py-12 text-center space-y-2.5 bg-slate-50 dark:bg-[#0E1420] rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
                  <Package className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto" />
                  <div className="text-sm font-bold text-slate-800 dark:text-white">
                    {isReplenishMode
                      ? `Belum Ada Produk yang Perlu Di-Replenish ke ${toWhName}`
                      : `Belum Ada Produk yang Perlu Ditarik ke ${toWhName}`}
                  </div>
                  <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
                    {isReplenishMode
                      ? `Tidak ditemukan produk dengan stok ${toWhName} ${
                          onlyZeroInMain ? '0 pcs' : `≤ ${mainLowThreshold} pcs`
                        } dan stok ${fromWhName} ≥ ${supportAbundantThreshold} pcs. Longgarkan batas variabel di atas untuk melihat kandidat lain.`
                      : `Tidak ditemukan produk dengan stok ${fromWhName} ≥ ${mainExcessThreshold} pcs yang tersisa di atas buffer aman ${mainKeepBuffer} pcs. Turunkan batas berlebih atau ubah kondisi ${toWhName}.`}
                  </p>
                </div>
              ) : viewMode === 'LIST' ? (
                <div className="space-y-1.5">{visibleItems.map(renderItemRow)}</div>
              ) : (
                <div className="space-y-3">
                  {groupedItems.map((grp) => (
                    <div
                      key={grp.key}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0E1420]/50 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 bg-white dark:bg-[#161F30] border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-black text-slate-900 dark:text-white">
                            {grp.header}
                          </span>
                          <span className="text-[11px] text-slate-500 truncate">{grp.sub}</span>
                        </div>
                        <span className="font-mono font-bold text-[11px] text-indigo-700 dark:text-indigo-300 tabular-nums shrink-0">
                          {grp.items.length} baris · {grp.pcs} pcs
                        </span>
                      </div>
                      <div className="p-2.5 space-y-1.5">
                        {grp.items.map(renderItemRow)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Optional note */}
              {visibleItems.length > 0 && (
                <div className="pt-2">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Catatan opsional untuk Surat Jalan & Picker (mis. Prioritas restock Dress sebelum live malam)..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-3 md:px-6 md:py-3.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="text-[11px] text-slate-500 hidden md:block">
                Membuat Tugas Picking di aplikasi ({direction === 'REPLENISH_TO_MAIN' ? 'RPL' : direction === 'REPLENISH_KOLI_TO_WH2' ? 'RP2' : direction === 'PULL_FROM_MAIN' ? 'TRK' : 'TK2'}) sekaligus mencetak Surat Jalan A4 ber-QR <span className="font-mono font-bold">#OUT</span>.
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 w-full md:w-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-xl cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={selectionSummary.checkedItems.length === 0 || isSubmitting}
                  onClick={handleCopyDraftWa}
                  className="px-3.5 py-2 text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {copiedWa ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedWa ? 'Tersalin' : 'Salin WA'}</span>
                </button>
                <button
                  type="button"
                  disabled={selectionSummary.checkedItems.length === 0 || isSubmitting}
                  onClick={handleCreateTaskAndPrint}
                  className="px-4 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shadow-xs"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isSubmitting
                      ? 'Membuat Tugas...'
                      : `Buat Tugas Picking & Cetak A4 (${selectionSummary.totalPcs} pcs)`}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
