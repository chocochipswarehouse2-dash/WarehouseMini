import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { NumberInput } from '../common/NumberInput';
import {
  Layers,
  Sliders,
  LayoutGrid,
  List,
  Search,
  Plus,
  Trash2,
  Save,
  X,
  AlertTriangle,
  CheckCircle2,
  ArrowRightLeft,
  Sparkles,
  Copy,
  Check,
  MapPin,
  Package,
  RefreshCw,
  Edit3,
  ArrowRight,
  ArrowDownToLine,
  ArrowUpFromLine,
  History,
  RotateCcw,
  Printer,
  Send,
  Boxes,
  FileText,
  Archive,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Users,
  Map as MapIcon,
  Building2,
  Loader2,
} from 'lucide-react';
import type { StockRealtimeItem, UserSession, LogProdukItem, ProductItem, PutawayTask } from '../../types';
import { supabaseFetch } from '../../services/supabase';
import { hasPermission, isStoreAccountSession, isSuperadmin } from '../../services/permissions';
import { formatOperatorWithPersonName } from '../../utils/userResolver';
import { LocationRelocationModal } from './LocationRelocationModal';
import { PutawayCreateModal } from './PutawayCreateModal';
import { PutawayPreviewModal } from './PutawayPreviewModal';
import { PutawayWorkspaceModal } from './PutawayWorkspaceModal';
import { TargetedReplenishModal } from './TargetedReplenishModal';
import { InterWarehouseReplenishModal } from './InterWarehouseReplenishModal';
import { RackVisualElevationView } from './RackVisualElevationView';
import { RackCapacityMobileView } from './RackCapacityMobileView';
import {
  createInterWarehousePickingTaskAndMeta,
  printTransferPickingSuratJalanA4,
} from '../../services/interWarehouseTransferService';
import {
  fetchPutawayTasks,
  cancelPutawayTask,
  getActivePutawayTaskForSource,
  computeReservedDestinationSpace,
  computeReservedSourceQtyByLocSku,
  subscribePutawayRealtime,
} from '../../services/putawayService';
import {
  readActivePutawaySession,
  saveActivePutawaySession,
  setActivePutawaySessionMinimized,
  getPutawayOutboxBatches,
  syncAllPutawayOutboxBatches,
} from '../../services/scannerOutboxService';
import {
  printPutawayRouteA4,
  printPutawayRouteThermal,
} from '../../utils/putawayPrintUtils';
import {
  cleanProductName,
  extractCleanSizeToken,
  extractSizeFromSku,
  isRealSize,
  resolveProductName,
  resolveProductDisplaySize,
  inferCategoryFromProductName,
  lookupCategoryByName,
  partialSearchMatch,
  rankProductPartialMatches,
} from '../../utils/sortUtils';
import {
  type RackCapacityConfig,
  type RackZoneRule,
  type RackZoneColor,
  type RackUnitConfig,
  type StorageContainerType,
  type ComputedRackSlot,
  type SimulationMove,
  type RackStatusLevel,
  type EnrichedCatalogEntry,
  type WarehouseBuilding,
  DEFAULT_WAREHOUSE_BUILDINGS,
  DEFAULT_CUSTOM_AREAS,
  getDefaultWarehouseIdForZone,
  loadLocalRackCapacityConfig,
  fetchRackCapacityConfig,
  persistRackCapacityConfig,
  normalizeAndMigrateRackConfig,
  computeAllRackSlots,
  getRecommendedNearbyRacks,
  getDefaultRackCapacityConfig,
  isExcludedFromWarehouseRelocation,
  getKoliToAbcdRefillSummary,
  generateConsolidatedKoliRefillMoves,
  generateConsolidatedOverloadMoves,
  getScatteredSkuSummary,
  generateConsolidatedSkuScatteredMoves,
  type ScatteredSkuSummary,
  getAbcdToKoliEvacuationSummary,
  generateConsolidatedAbcdToKoliMoves,
  buildEnrichedCatalogMap,
  isPutawayEligibleSource,
  isReplenishTargetSlot,
  getSafeTargetCapacity,
  resolveZoneStorageType,
  resolveZoneRackUnits,
  buildAutoRackUnitsForZone,
  buildRackToOverheadKoliMap,
  getDefaultOverheadKoliPrefix,
  type AbcdToKoliRuleConfig,
  DEFAULT_ABCD_TO_KOLI_RULE,
  type InterWarehouseDirection,
  type SlowMovingWindowDays,
  detectPrimaryAndSupportBuildings,
  generateInterWarehouseTransferPlan,
} from '../../services/rackCapacityService';
import {
  fetchSkuVelocityBundle,
  getCachedSkuVelocityBundle,
  normalizeSlowMovingWindowDays,
  type SkuVelocityBundle,
} from '../../services/skuVelocityService';

interface RackCapacityDashboardProps {
  stockRows: StockRealtimeItem[];
  productCatalog?: ProductItem[];
  session?: UserSession | null;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onOpenPrintModal?: (lokasi: string) => void;
  onOpenFloorplan2D?: () => void;
  onRefreshStock?: () => void;
  onRelocationSuccess?: () => void;
  isRefreshingStock?: boolean;
  lastSyncedAt?: number;
}

type ViewMode = 'VISUAL' | 'GRID' | 'TABLE';
type StatusFilter = 'ALL' | 'OVERLOAD' | 'WARNING_FULL' | 'SAFE' | 'EMPTY';
type SetupTab = 'ZONES' | 'RACK_UNITS' | 'SINGLE_OVERRIDE' | 'ADD_ZONE' | 'BUFFER_RULES' | 'BUILDINGS';

const COLOR_STYLES: Record<
  RackZoneColor,
  {
    border: string;
    bgSoft: string;
    bar: string;
    text: string;
  }
> = {
  rose: {
    border: 'border-rose-200 dark:border-rose-900/60',
    bgSoft: 'bg-rose-50/70 dark:bg-rose-950/20',
    bar: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
  },
  blue: {
    border: 'border-blue-200 dark:border-blue-900/60',
    bgSoft: 'bg-blue-50/70 dark:bg-blue-950/20',
    bar: 'bg-blue-500',
    text: 'text-blue-600 dark:text-blue-400',
  },
  emerald: {
    border: 'border-emerald-200 dark:border-emerald-900/60',
    bgSoft: 'bg-emerald-50/70 dark:bg-emerald-950/20',
    bar: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
  },
  amber: {
    border: 'border-amber-200 dark:border-amber-900/60',
    bgSoft: 'bg-amber-50/70 dark:bg-amber-950/20',
    bar: 'bg-amber-500',
    text: 'text-amber-600 dark:text-amber-400',
  },
  purple: {
    border: 'border-purple-200 dark:border-purple-900/60',
    bgSoft: 'bg-purple-50/70 dark:bg-purple-950/20',
    bar: 'bg-purple-500',
    text: 'text-purple-600 dark:text-purple-400',
  },
  cyan: {
    border: 'border-cyan-200 dark:border-cyan-900/60',
    bgSoft: 'bg-cyan-50/70 dark:bg-cyan-950/20',
    bar: 'bg-cyan-500',
    text: 'text-cyan-600 dark:text-cyan-400',
  },
  slate: {
    border: 'border-slate-200 dark:border-slate-800',
    bgSoft: 'bg-slate-50 dark:bg-slate-900/40',
    bar: 'bg-slate-500',
    text: 'text-slate-600 dark:text-slate-400',
  },
};

const COLOR_BAR_CLASSES: Record<RackZoneColor, string> = {
  rose: 'bg-rose-600',
  blue: 'bg-blue-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  purple: 'bg-purple-600',
  cyan: 'bg-cyan-600',
  slate: 'bg-slate-600',
};

function getStatusVisual(status: RackStatusLevel) {
  switch (status) {
    case 'OVERLOAD':
      return {
        label: 'Overload',
        cardBorder: 'border-rose-400 dark:border-rose-600/80 ring-1 ring-rose-500/20',
        liquidBg: 'bg-rose-500/5 dark:bg-rose-500/10',
        barBg: 'bg-rose-600',
        textColor: 'text-rose-600 dark:text-rose-400',
        pulseClass: '',
      };
    case 'FULL':
      return {
        label: 'Penuh (100%)',
        cardBorder: 'border-rose-300 dark:border-rose-800/80',
        liquidBg: 'bg-rose-500/5 dark:bg-rose-500/10',
        barBg: 'bg-rose-500',
        textColor: 'text-rose-600 dark:text-rose-400',
        pulseClass: '',
      };
    case 'WARNING':
      return {
        label: 'Hampir Penuh',
        cardBorder: 'border-amber-300 dark:border-amber-800/80',
        liquidBg: 'bg-amber-500/5 dark:bg-amber-500/10',
        barBg: 'bg-amber-500',
        textColor: 'text-amber-600 dark:text-amber-400',
        pulseClass: '',
      };
    case 'SAFE':
      return {
        label: 'Tersedia',
        cardBorder: 'border-emerald-200 dark:border-emerald-800/70',
        liquidBg: 'bg-emerald-500/5 dark:bg-emerald-500/10',
        barBg: 'bg-emerald-500',
        textColor: 'text-emerald-600 dark:text-emerald-400',
        pulseClass: '',
      };
    case 'EMPTY':
    default:
      return {
        label: 'Kosong',
        cardBorder: 'border-slate-200 dark:border-slate-800',
        liquidBg: 'bg-transparent',
        barBg: 'bg-slate-300 dark:bg-slate-700',
        textColor: 'text-slate-400 dark:text-slate-500',
        pulseClass: '',
      };
  }
}

function parseRackLocationsExpression(raw: string): string[] {
  const tokens = raw
    .toUpperCase()
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const result: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const rangeMatch = token.match(/^([A-Z]+)(\d+)(?:-|\.\.)([A-Z]*)(\d+)$/);
    if (rangeMatch) {
      const [, prefix1, startStr, prefix2, endStr] = rangeMatch;
      if (!prefix2 || prefix2 === prefix1) {
        const startNum = parseInt(startStr, 10);
        const endNum = parseInt(endStr, 10);
        const padLen = Math.max(startStr.length, endStr.length);
        const lo = Math.min(startNum, endNum);
        const hi = Math.max(startNum, endNum);
        const count = hi - lo + 1;
        if (count > 0 && count <= 500) {
          for (let n = lo; n <= hi; n++) {
            const code = `${prefix1}${String(n).padStart(padLen, '0')}`;
            if (!seen.has(code)) {
              seen.add(code);
              result.push(code);
            }
          }
          continue;
        }
      }
    }
    if (!seen.has(token)) {
      seen.add(token);
      result.push(token);
    }
  }

  return result;
}

export const RackCapacityDashboard: React.FC<RackCapacityDashboardProps> = ({
  stockRows,
  productCatalog = [],
  session,
  onNotify,
  onOpenPrintModal,
  onOpenFloorplan2D,
  onRefreshStock,
  onRelocationSuccess,
  isRefreshingStock,
  lastSyncedAt,
}) => {
  const [config, setConfig] = useState<RackCapacityConfig>(() => loadLocalRackCapacityConfig());
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Filters & View State
  const [viewMode, setViewMode] = useState<ViewMode>('GRID');
  const [selectedArea, setSelectedArea] = useState<string>('ALL');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isZonesExpanded, setIsZonesExpanded] = useState<boolean>(true);

  // Selected Rack for Detail Drawer / Mobile Bottom Sheet
  const [selectedRackLokasi, setSelectedRackLokasi] = useState<string | null>(null);
  const [mobileDetailTab, setMobileDetailTab] = useState<'produk' | 'saran' | 'riwayat' | 'atur'>('produk');
  const [rackLogs, setRackLogs] = useState<LogProdukItem[]>([]);
  const [loadingRackLogs, setLoadingRackLogs] = useState(false);

  useEffect(() => {
    if (selectedRackLokasi) {
      setMobileDetailTab('produk');
    }
  }, [selectedRackLokasi]);

  // Quick Edit in Drawer or Table
  const [editCapValue, setEditCapValue] = useState<number>(25);
  const [editCatValue, setEditCatValue] = useState<string>('');
  const [editNotesValue, setEditNotesValue] = useState<string>('');
  const [inlineEditingLoc, setInlineEditingLoc] = useState<string | null>(null);
  const [inlineEditCap, setInlineEditCap] = useState<number>(25);

  // Setup Modal State
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('ALL');
  const [isSetupModalOpen, setIsSetupModalOpen] = useState(false);
  const [setupTab, setSetupTab] = useState<SetupTab>('ZONES');
  const [draftZones, setDraftZones] = useState<RackZoneRule[]>([]);
  const [draftRackUnits, setDraftRackUnits] = useState<RackUnitConfig[]>([]);
  const [unitSetupZoneId, setUnitSetupZoneId] = useState<string>('zone_wh_a');
  const [unitSetupLevels, setUnitSetupLevels] = useState<number>(4);
  const [unitSetupCols, setUnitSetupCols] = useState<3 | 4>(4);
  const [unitSetupOrder, setUnitSetupOrder] = useState<'TOP_TO_BOTTOM' | 'BOTTOM_TO_TOP'>('TOP_TO_BOTTOM');
  const [unitSetupKoliPrefix, setUnitSetupKoliPrefix] = useState<string>('KA');
  const [unitSetupKoliCap, setUnitSetupKoliCap] = useState<number>(50);
  const [draftBuildings, setDraftBuildings] = useState<WarehouseBuilding[]>(() =>
    DEFAULT_WAREHOUSE_BUILDINGS.map((b) => ({ ...b, floorLabels: [...b.floorLabels] }))
  );
  const [singleOverrideLoc, setSingleOverrideLoc] = useState('');
  const [singleOverrideCap, setSingleOverrideCap] = useState<number>(25);
  const [singleOverrideCat, setSingleOverrideCat] = useState('');
  const [singleOverrideArea, setSingleOverrideArea] = useState('Warehouse');

  // New Zone Form State
  const [newZoneWarehouseId, setNewZoneWarehouseId] = useState('gudang_3_wh_new');
  const [newZoneMode, setNewZoneMode] = useState<'RANGE' | 'STATIC'>('RANGE');
  const [newZoneStaticText, setNewZoneStaticText] = useState('');
  const [newZoneArea, setNewZoneArea] = useState('Warehouse');
  const [newZoneName, setNewZoneName] = useState('');
  const [newZonePrefix, setNewZonePrefix] = useState('');
  const [newZoneStart, setNewZoneStart] = useState<number>(1);
  const [newZoneEnd, setNewZoneEnd] = useState<number>(50);
  const [newZonePad, setNewZonePad] = useState<number>(3);
  const [newZoneCat, setNewZoneCat] = useState('');
  const [newZoneCap, setNewZoneCap] = useState<number>(30);
  const [newZoneColor, setNewZoneColor] = useState<RackZoneColor>('blue');

  // New Building Form State (Setup Tab: BUILDINGS)
  const [newBldName, setNewBldName] = useState('');
  const [newBldShortName, setNewBldShortName] = useState('');
  const [newBldRukoCount, setNewBldRukoCount] = useState<number>(1);
  const [newBldWidthMult, setNewBldWidthMult] = useState<1 | 2>(1);
  const [newBldFloorsCount, setNewBldFloorsCount] = useState<number>(4);
  const [newBldDesc, setNewBldDesc] = useState('');

  const buildings = useMemo(
    () =>
      config.buildings && config.buildings.length > 0
        ? config.buildings
        : DEFAULT_WAREHOUSE_BUILDINGS,
    [config.buildings]
  );
  const totalRukoCount = useMemo(
    () => buildings.reduce((sum, b) => sum + (Number(b.rukoCount) || 1), 0),
    [buildings]
  );

  // Rekomendasi Pindah & Refill Rak State
  const [simulationMoves, setSimulationMoves] = useState<SimulationMove[]>([]);
  const [isSimPanelOpen, setIsSimPanelOpen] = useState(false);
  const [simFromLoc, setSimFromLoc] = useState('');
  const [simToLoc, setSimToLoc] = useState('');
  const [simSku, setSimSku] = useState('');
  const [isSimSkuOpen, setIsSimSkuOpen] = useState(false);
  const [simQty, setSimQty] = useState<number>(1);
  const [copiedSimText, setCopiedSimText] = useState(false);
  const [isSjPrintModalOpen, setIsSjPrintModalOpen] = useState(false);
  const [evacRule, setEvacRule] = useState<AbcdToKoliRuleConfig>(
    () => config.evacuationRule || DEFAULT_ABCD_TO_KOLI_RULE
  );
  const [showEvacConfig, setShowEvacConfig] = useState(false);

  // Relokasi Lokasi Rak & Multi-Select State
  const [isRelocationModalOpen, setIsRelocationModalOpen] = useState(false);
  const [relocationInitialFromLoc, setRelocationInitialFromLoc] = useState('');
  const [relocationInitialFromLocations, setRelocationInitialFromLocations] = useState<string[]>([]);
  const userIsSuperadmin = isSuperadmin(session ?? null);
  const canManageCapacityConfig =
    userIsSuperadmin || hasPermission(session ?? null, 'action_edit_master');
  const canUsePutaway =
    !isStoreAccountSession(session ?? null) &&
    (!session ||
      userIsSuperadmin ||
      hasPermission(session, 'menu_ops_putaway') ||
      hasPermission(session, 'menu_ops_picking') ||
      hasPermission(session, 'menu_ops_inventory'));
  const canRelocateRack =
    !isStoreAccountSession(session ?? null) &&
    (!session ||
      userIsSuperadmin ||
      hasPermission(session, 'menu_ops_inventory') ||
      hasPermission(session, 'tab_ops_mutasi_scanner') ||
      hasPermission(session, 'menu_ops_mutasi'));
  const canMultiSelectRacks = canUsePutaway || canRelocateRack || userIsSuperadmin;

  const currentOperatorName = session?.username || session?.name || 'Operator';

  // Tugas Putaway States
  const [putawayTasks, setPutawayTasks] = useState<PutawayTask[]>([]);
  const [isPutawayPanelOpen, setIsPutawayPanelOpen] = useState(false);
  const [isPutawayCreateOpen, setIsPutawayCreateOpen] = useState(false);
  const [putawayPanelTab, setPutawayPanelTab] = useState<'AKTIF' | 'RIWAYAT'>('AKTIF');
  const [previewPutawaySources, setPreviewPutawaySources] = useState<string[] | null>(null);
  const [replenishTargetLocations, setReplenishTargetLocations] = useState<string[] | null>(null);
  const [interWhModalDirection, setInterWhModalDirection] = useState<InterWarehouseDirection | null>(null);
  const [isCreatingSimPickingTask, setIsCreatingSimPickingTask] = useState<boolean>(false);
  const [isToolsHubExpanded, setIsToolsHubExpanded] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('wms_rack_tools_hub_expanded_v1');
      if (saved === '0' || saved === 'false') return false;
    } catch {}
    return true;
  });
  const toggleToolsHubExpanded = useCallback(() => {
    setIsToolsHubExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wms_rack_tools_hub_expanded_v1', next ? '1' : '0');
      } catch {}
      return next;
    });
  }, []);
  const [activePutawayTask, setActivePutawayTask] = useState<PutawayTask | null>(() => {
    const saved = readActivePutawaySession();
    if (saved && !saved.isMinimized && saved.task?.status === 'AKTIF') {
      return saved.task;
    }
    return null;
  });
  const [putawayOutboxCount, setPutawayOutboxCount] = useState<number>(
    () => getPutawayOutboxBatches().length
  );

  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedMultiLocs, setSelectedMultiLocs] = useState<Set<string>>(() => new Set());
  const [lastMultiClickedLoc, setLastMultiClickedLoc] = useState<string | null>(null);

  // Build Master Produk lookup map (shared WeakMap cache across RackCapacityDashboard & LocationRelocationModal)
  const catalogMap = useMemo(() => buildEnrichedCatalogMap(productCatalog), [productCatalog]);
  const overheadKoliByTargetRack = useMemo(() => buildRackToOverheadKoliMap(config), [config]);

  // Lazy watermark-gated SKU velocity snapshot (Supabase C, 0 byte egress to Supabase A)
  const [velocityBundle, setVelocityBundle] = useState<SkuVelocityBundle | null>(() =>
    getCachedSkuVelocityBundle()
  );
  useEffect(() => {
    let mounted = true;
    fetchSkuVelocityBundle(false).then((bundle) => {
      if (mounted && bundle) setVelocityBundle(bundle);
    });
    return () => {
      mounted = false;
    };
  }, []);
  const velocityMap = velocityBundle?.map ?? null;
  const slowMovingWindowDays = normalizeSlowMovingWindowDays(config.slowMovingWindowDays);

  const handleChangeSlowMovingDays = useCallback(
    async (days: SlowMovingWindowDays) => {
      const nextDays = normalizeSlowMovingWindowDays(days);
      if (nextDays === normalizeSlowMovingWindowDays(config.slowMovingWindowDays)) return;
      const nextCfg = { ...config, slowMovingWindowDays: nextDays };
      setConfig(nextCfg);
      try {
        const saved = await persistRackCapacityConfig(nextCfg, currentOperatorName);
        setConfig(saved);
        onNotify?.(
          `Ambang Slow Moving diubah ke ${nextDays} hari tanpa penjualan (Online + Store).`,
          'success'
        );
      } catch (err: any) {
        onNotify?.(`Gagal menyimpan ambang Slow Moving: ${err?.message || String(err)}`, 'error');
      }
    },
    [config, currentOperatorName, onNotify]
  );

  // Load remote config on mount + live sync saat user menyimpan di Setup Area & Lokasi
  useEffect(() => {
    let mounted = true;
    fetchRackCapacityConfig().then((remote) => {
      if (mounted) {
        setConfig(remote);
        if (remote.evacuationRule) {
          setEvacRule(remote.evacuationRule);
        }
      }
    });
    const onConfigUpdated = (e: Event) => {
      const next = (e as CustomEvent<RackCapacityConfig>)?.detail;
      if (mounted) {
        const resolved = next || loadLocalRackCapacityConfig();
        setConfig(resolved);
        if (resolved.evacuationRule) {
          setEvacRule(resolved.evacuationRule);
        }
      }
    };
    window.addEventListener('wms_rack_capacity_config_updated', onConfigUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('wms_rack_capacity_config_updated', onConfigUpdated);
    };
  }, []);

  // Load Putaway Tasks + Realtime Collab & Floating Dock Listeners
  const loadPutawayTasks = useCallback(async (force = false) => {
    try {
      const list = await fetchPutawayTasks(force);
      setPutawayTasks(list);
    } catch {}
  }, []);

  useEffect(() => {
    loadPutawayTasks(false);
    const unsubPutawayRealtime = subscribePutawayRealtime(() => {
      loadPutawayTasks(true);
    });

    const onTasksUpdated = () => loadPutawayTasks(false);
    const onOutboxUpdated = () => setPutawayOutboxCount(getPutawayOutboxBatches().length);
    const onMaximizeSession = () => {
      const saved = readActivePutawaySession();
      if (saved && saved.task && saved.task.status === 'AKTIF') {
        setActivePutawayTask(saved.task);
      } else {
        setIsPutawayPanelOpen(true);
      }
    };
    const onMinimizeSession = () => setActivePutawayTask(null);
    const onCloseSession = () => setActivePutawayTask(null);
    const onOnlineSyncOutbox = () => {
      if (getPutawayOutboxBatches().length > 0) {
        syncAllPutawayOutboxBatches()
          .then((res) => {
            setPutawayOutboxCount(res.remainingBatches);
            if (res.syncedBatches > 0) {
              onNotify?.(
                `✅ ${res.syncedBatches} Tugas Putaway offline berhasil disinkronkan!`,
                'success'
              );
              loadPutawayTasks(true);
              if (onRelocationSuccess) onRelocationSuccess();
              else onRefreshStock?.();
            }
          })
          .catch(() => {});
      }
    };

    window.addEventListener('wms_putaway_tasks_updated', onTasksUpdated);
    window.addEventListener('wms_putaway_outbox_updated', onOutboxUpdated);
    window.addEventListener('wms_maximize_putaway_session', onMaximizeSession);
    window.addEventListener('wms_minimize_putaway_session', onMinimizeSession);
    window.addEventListener('wms_close_putaway_session', onCloseSession);
    window.addEventListener('online', onOnlineSyncOutbox);

    return () => {
      unsubPutawayRealtime();
      window.removeEventListener('wms_putaway_tasks_updated', onTasksUpdated);
      window.removeEventListener('wms_putaway_outbox_updated', onOutboxUpdated);
      window.removeEventListener('wms_maximize_putaway_session', onMaximizeSession);
      window.removeEventListener('wms_minimize_putaway_session', onMinimizeSession);
      window.removeEventListener('wms_close_putaway_session', onCloseSession);
      window.removeEventListener('online', onOnlineSyncOutbox);
    };
  }, [loadPutawayTasks, onNotify, onRefreshStock, onRelocationSuccess]);

  // Listen for Dashboard Work-Tool deep-links (Relokasi, Putaway, Rekomendasi Pindah, Setup)
  useEffect(() => {
    const activateTool = (tool: string) => {
      if (tool === 'relocation' && canRelocateRack) {
        setRelocationInitialFromLocations([]);
        setRelocationInitialFromLoc('');
        setIsRelocationModalOpen(true);
      } else if (tool === 'putaway' && canUsePutaway) {
        setIsPutawayPanelOpen(true);
        setIsPutawayCreateOpen(true);
      } else if (tool === 'recommendation') {
        setIsSimPanelOpen(true);
      } else if (tool === 'replenish_wh1') {
        setInterWhModalDirection('REPLENISH_TO_MAIN');
      } else if (tool === 'replenish_wh2') {
        setInterWhModalDirection('REPLENISH_KOLI_TO_WH2');
      } else if (tool === 'pull_wh2') {
        setInterWhModalDirection('PULL_FROM_MAIN');
      } else if (tool === 'pull_wh2_koli') {
        setInterWhModalDirection('PULL_WH2_TO_KOLI');
      } else if (tool === 'setup' || tool === 'setup_buildings' || tool === 'setup_zones') {
        if (canManageCapacityConfig) {
          const normalized = normalizeAndMigrateRackConfig(config);
          setDraftZones(normalized.zones.map((z) => ({ ...z })));
          setDraftBuildings(
            (normalized.buildings || DEFAULT_WAREHOUSE_BUILDINGS).map((b) => ({
              ...b,
              floorLabels: [...b.floorLabels],
            }))
          );
          if (tool === 'setup_buildings') setSetupTab('BUILDINGS');
          else if (tool === 'setup_zones') setSetupTab('ZONES');
          setIsSetupModalOpen(true);
        }
      } else if (tool === 'multiselect' && canMultiSelectRacks) {
        setIsMultiSelectMode(true);
      }
    };

    const pending = (window as any).__wms_pending_rack_tool;
    if (pending) {
      delete (window as any).__wms_pending_rack_tool;
      activateTool(String(pending));
    }

    const handleToolEvent = (e: Event) => {
      const tool = (e as CustomEvent<{ tool?: string }>)?.detail?.tool;
      if (tool) {
        delete (window as any).__wms_pending_rack_tool;
        activateTool(tool);
      }
    };
    window.addEventListener('wms_rack_capacity_tool', handleToolEvent);
    return () => window.removeEventListener('wms_rack_capacity_tool', handleToolEvent);
  }, [canRelocateRack, canUsePutaway, canManageCapacityConfig, canMultiSelectRacks, config]);

  const activePutawayTasks = useMemo(
    () => putawayTasks.filter((t) => t.status === 'AKTIF'),
    [putawayTasks]
  );
  const historyPutawayTasks = useMemo(
    () => putawayTasks.filter((t) => t.status !== 'AKTIF'),
    [putawayTasks]
  );
  const activePutawayBySource = useMemo(() => {
    const map = new Map<string, PutawayTask>();
    for (const t of activePutawayTasks) {
      for (const loc of t.source_locations || []) {
        const key = String(loc || '').trim().toUpperCase();
        if (key && !map.has(key)) map.set(key, t);
      }
    }
    return map;
  }, [activePutawayTasks]);
  const reservedSourceQtyMap = useMemo(
    () => computeReservedSourceQtyByLocSku(activePutawayTasks),
    [activePutawayTasks]
  );
  const reservedDestQtyMap = useMemo(
    () => computeReservedDestinationSpace(activePutawayTasks),
    [activePutawayTasks]
  );

  // Inter-warehouse primary pair (Warehouse 1 <-> Warehouse 2) & live quick counts (0 byte egress)
  const interWhPair = useMemo(() => {
    const pair = detectPrimaryAndSupportBuildings(buildings);
    const mainBld = buildings.find((b) => b.id === pair.mainBuildingId) || buildings[0];
    const supBld = buildings.find((b) => b.id === pair.supportBuildingId) || buildings[buildings.length - 1];
    return {
      mainBuildingId: pair.mainBuildingId,
      supportBuildingId: pair.supportBuildingId,
      mainShortName: mainBld?.shortName || 'Warehouse 1',
      supportShortName: supBld?.shortName || 'Warehouse 2',
    };
  }, [buildings]);

  // Compute all rack slots in real-time (enriched with Master Produk names & sizes)
  const allSlots = useMemo(
    () => computeAllRackSlots(config, stockRows, simulationMoves, catalogMap),
    [config, stockRows, simulationMoves, catalogMap]
  );

  const interWhQuickCounts = useMemo(() => {
    const rep = generateInterWarehouseTransferPlan({
      direction: 'REPLENISH_TO_MAIN',
      mainBuildingId: interWhPair.mainBuildingId,
      supportBuildingId: interWhPair.supportBuildingId,
      allSlots,
      catalogMap,
      existingMoves: simulationMoves,
      reservedSourceQtyMap,
      reservedDestQtyMap,
      overheadKoliByTargetRack,
      mainLowThreshold: Math.max(0, Number(config.refillTriggerThreshold) || 3),
      supportAbundantThreshold: 6,
      replenishMaxPerSku: Math.max(0, Number(config.refillMaxPerSkuAbcd) || 12),
      safeOccupancyPercent: Math.max(50, Math.min(100, Number(config.safeOccupancyCapPercent) || 85)),
      maxItems: 120,
      velocityMap,
      slowMovingWindowDays,
    });
    const repWh2 = generateInterWarehouseTransferPlan({
      direction: 'REPLENISH_KOLI_TO_WH2',
      mainBuildingId: interWhPair.mainBuildingId,
      supportBuildingId: interWhPair.supportBuildingId,
      allSlots,
      catalogMap,
      existingMoves: simulationMoves,
      reservedSourceQtyMap,
      reservedDestQtyMap,
      overheadKoliByTargetRack,
      mainLowThreshold: Math.max(0, Number(config.refillTriggerThreshold) || 3),
      supportAbundantThreshold: 6,
      replenishMaxPerSku: Math.max(0, Number(config.refillMaxPerSkuAbcd) || 12),
      safeOccupancyPercent: Math.max(50, Math.min(100, Number(config.safeOccupancyCapPercent) || 85)),
      maxItems: 120,
      velocityMap,
      slowMovingWindowDays,
    });
    const pull = generateInterWarehouseTransferPlan({
      direction: 'PULL_FROM_MAIN',
      mainBuildingId: interWhPair.mainBuildingId,
      supportBuildingId: interWhPair.supportBuildingId,
      allSlots,
      catalogMap,
      existingMoves: simulationMoves,
      reservedSourceQtyMap,
      reservedDestQtyMap,
      mainExcessThreshold: Math.max(10, Number(config.evacuationRule?.minStockThreshold) || 15),
      mainKeepBuffer: Math.max(2, Number(config.evacuationRule?.mandatoryPickingBuffer) || 6),
      pullSupportFilter: 'PRIORITIZE_LOW',
      supportLowThreshold: 3,
      includeOverloadRacks: true,
      pullEvacuatePercent: Math.max(20, Math.min(100, Number(config.evacuationRule?.evacuatePercent) || 60)),
      safeOccupancyPercent: Math.max(50, Math.min(100, Number(config.safeOccupancyCapPercent) || 85)),
      maxItems: 120,
      velocityMap,
      slowMovingWindowDays,
    });
    const pullWh2Koli = generateInterWarehouseTransferPlan({
      direction: 'PULL_WH2_TO_KOLI',
      mainBuildingId: interWhPair.mainBuildingId,
      supportBuildingId: interWhPair.supportBuildingId,
      allSlots,
      catalogMap,
      existingMoves: simulationMoves,
      reservedSourceQtyMap,
      reservedDestQtyMap,
      mainExcessThreshold: Math.max(10, Number(config.evacuationRule?.minStockThreshold) || 15),
      mainKeepBuffer: Math.max(2, Number(config.evacuationRule?.mandatoryPickingBuffer) || 6),
      pullSupportFilter: 'PRIORITIZE_LOW',
      supportLowThreshold: 3,
      includeOverloadRacks: true,
      pullEvacuatePercent: Math.max(20, Math.min(100, Number(config.evacuationRule?.evacuatePercent) || 60)),
      safeOccupancyPercent: Math.max(50, Math.min(100, Number(config.safeOccupancyCapPercent) || 85)),
      maxItems: 120,
      velocityMap,
      slowMovingWindowDays,
    });
    return {
      replenishSkus: rep.totalRecommendedSkus,
      replenishPcs: rep.totalRecommendedPcs,
      replenishWh2Skus: repWh2.totalRecommendedSkus,
      replenishWh2Pcs: repWh2.totalRecommendedPcs,
      pullSkus: pull.totalRecommendedSkus,
      pullPcs: pull.totalRecommendedPcs,
      pullWh2KoliSkus: pullWh2Koli.totalRecommendedSkus,
    };
  }, [
    interWhPair,
    allSlots,
    catalogMap,
    simulationMoves,
    reservedSourceQtyMap,
    reservedDestQtyMap,
    overheadKoliByTargetRack,
    config.refillTriggerThreshold,
    config.refillMaxPerSkuAbcd,
    config.safeOccupancyCapPercent,
    config.evacuationRule,
    velocityMap,
    slowMovingWindowDays,
  ]);

  const slotByLokasi = useMemo(() => {
    const map = new Map<string, ComputedRackSlot>();
    for (const s of allSlots) map.set(s.lokasi, s);
    return map;
  }, [allSlots]);

  const selectedSlot = useMemo(
    () => (selectedRackLokasi ? slotByLokasi.get(selectedRackLokasi) || null : null),
    [selectedRackLokasi, slotByLokasi]
  );

  const selectedSlotPutawayInfo = useMemo(() => {
    if (!selectedSlot) {
      return {
        isEligibleSource: false,
        activeTask: undefined as PutawayTask | undefined,
        unclaimedQty: 0,
      };
    }
    const upperLoc = selectedSlot.lokasi.toUpperCase();
    const isEligibleSource =
      selectedSlot.currentQty > 0 &&
      isPutawayEligibleSource(selectedSlot.area, selectedSlot.lokasi);
    const activeTask = getActivePutawayTaskForSource(activePutawayTasks, upperLoc);
    let unclaimedQty = 0;
    if (isEligibleSource) {
      for (const it of selectedSlot.items || []) {
        const reserved = reservedSourceQtyMap.get(`${upperLoc}__${it.sku.toUpperCase()}`) || 0;
        unclaimedQty += Math.max(0, (Number(it.qty) || 0) - reserved);
      }
    }
    return { isEligibleSource, activeTask, unclaimedQty };
  }, [selectedSlot, activePutawayTasks, reservedSourceQtyMap]);

  const selectedSlotReplenishEligible = useMemo(() => {
    if (!selectedSlot || !isReplenishTargetSlot(selectedSlot)) return false;
    if (selectedSlot.currentQty === 0) return true;
    const safeCap = getSafeTargetCapacity(
      selectedSlot.maxCapacity,
      config.safeOccupancyCapPercent ?? 75
    );
    const reservedDest = reservedDestQtyMap.get(selectedSlot.lokasi.toUpperCase()) || 0;
    return selectedSlot.simulatedQty + reservedDest < safeCap;
  }, [selectedSlot, config.safeOccupancyCapPercent, reservedDestQtyMap]);

  // Sync drawer quick-edit fields when a rack is selected
  useEffect(() => {
    if (!selectedSlot) return;
    setEditCapValue(selectedSlot.maxCapacity);
    setEditCatValue(selectedSlot.category);
    setEditNotesValue(selectedSlot.notes || '');

    // Load recent mutation logs for this rack from log_produk
    let active = true;
    setLoadingRackLogs(true);
    supabaseFetch<LogProdukItem[]>(
      'log_produk',
      'GET',
      null,
      `lokasi=ilike.${encodeURIComponent(selectedSlot.lokasi)}&order=created_at.desc&limit=15`
    )
      .then((rows) => {
        if (active) setRackLogs(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setRackLogs([]);
      })
      .finally(() => {
        if (active) setLoadingRackLogs(false);
      });

    return () => {
      active = false;
    };
  }, [selectedSlot?.lokasi]);

  // 1. Kapasitas Penyimpanan Rak = A-E
  const isRakSlot = useCallback((s: ComputedRackSlot) => {
    const a = (s.area || '').toUpperCase();
    const l = (s.lokasi || '').toUpperCase();
    if (a === 'WAREHOUSE' || a === 'AKSESORIS') return true;
    if (/^[ABCDE]-?\d+/i.test(l)) return true;
    // Area kustom baru berkapasitas terbatas otomatis ikut masuk perhitungan Kapasitas Warehouse
    if (
      a &&
      !s.isUnlimitedCapacity &&
      a !== 'KOLIAN' &&
      a !== 'KOLI' &&
      a !== 'TRANSIT' &&
      a !== 'PERBAIKAN' &&
      a !== 'SORTIR' &&
      a !== 'BLOK F' &&
      a !== 'ONPROGRESS' &&
      a !== 'ANOMALI'
    ) {
      return true;
    }
    return false;
  }, []);

  // 2. Kapasitas Penyimpanan Koli = R, V, Z, X, CC, PMK, DF, SORTIR
  const isKoliSlot = useCallback((s: ComputedRackSlot) => {
    const a = (s.area || '').toUpperCase();
    const l = (s.lokasi || '').toUpperCase();
    if (a === 'KOLIAN' || a === 'KOLI' || a === 'TRANSIT' || a === 'PERBAIKAN') return true;
    if (/^[RVZ]-?\d+/i.test(l)) return true;
    if (/^X-?\d*/i.test(l) || l === 'X' || l === 'TRANSIT') return true;
    if (/^(CC|PMK|DF)-?\d*/i.test(l) || l === 'SORTIR') return true;
    return false;
  }, []);

  // 3. Kapasitas Blok F = Studio, Shopee, Tiktok, IGLive
  const isBlokFSlot = useCallback((s: ComputedRackSlot) => {
    const a = (s.area || '').toUpperCase();
    const l = (s.lokasi || '').toUpperCase();
    if (a === 'BLOK F') return true;
    if (['SHOPEE', 'TIKTOK', 'IGLIVE', 'STUDIO'].includes(l)) return true;
    if (l.includes('IG LIVE') || l.includes('IGLIVE')) return true;
    return false;
  }, []);

  // 4. Stok Virtual OnProgress = NEW001-999 & BIS001-999 (Kapasitas Tanpa Batas)
  const isOnProgressSlot = useCallback((s: ComputedRackSlot) => {
    const a = (s.area || '').toUpperCase();
    const l = (s.lokasi || '').toUpperCase();
    return Boolean(s.isUnlimitedCapacity || a === 'ONPROGRESS' || /^(NEW|BIS)\d{3}$/i.test(l));
  }, []);

  // Kapasitas Warehouse = Penyimpanan RAK + Koli secara total kapasitas
  const isWarehouseSlot = useCallback((s: ComputedRackSlot) => {
    return isRakSlot(s) || isKoliSlot(s);
  }, [isRakSlot, isKoliSlot]);

  // Backward-compatibility alias
  const isWarehouseRackSlot = isRakSlot;

  // Building-scoped slot list so filter tombol Semua Gedung / Gudang 1 / 2 / 3 updates KPI, Zona, & Grid simultaneously
  const buildingScopedSlots = useMemo(() => {
    if (selectedBuildingId === 'ALL') return allSlots;
    return allSlots.filter((s) => (s.warehouseId || 'gudang_1') === selectedBuildingId);
  }, [allSlots, selectedBuildingId]);

  const activeBuildingMeta = useMemo(
    () =>
      selectedBuildingId === 'ALL'
        ? null
        : buildings.find((b) => b.id === selectedBuildingId) || null,
    [buildings, selectedBuildingId]
  );

  // Global KPI & Zone Summaries (mengikuti Gedung / Building aktif)
  const summaryStats = useMemo(() => {
    // Category 1: Rak ABCD
    const rakStats = {
      rackCount: 0,
      totalCapacity: 0,
      totalFilled: 0,
      totalSimulated: 0,
      emptyCount: 0,
      safeCount: 0,
      warningFullCount: 0,
      overloadCount: 0,
    };

    // Category 2: Koli (R, V, Z, X, CC, PMK, DF, SORTIR)
    const koliStats = {
      rackCount: 0,
      totalCapacity: 0,
      totalFilled: 0,
      totalSimulated: 0,
      emptyCount: 0,
      safeCount: 0,
      warningFullCount: 0,
      overloadCount: 0,
      breakdown: {
        kolianFilled: 0,
        transitFilled: 0,
        perbaikanFilled: 0,
      },
    };

    // Category 3: Blok F (Studio, Shopee, Tiktok, IGLive)
    const blokFStats = {
      rackCount: 0,
      totalCapacity: 0,
      totalFilled: 0,
      totalSimulated: 0,
      emptyCount: 0,
      safeCount: 0,
      warningFullCount: 0,
      overloadCount: 0,
    };

    // Category 4: OnProgress Virtual (NEW001-999 & BIS001-999, Tanpa Batas Kapasitas)
    const onProgressStats = {
      rackCount: 0,
      totalCapacity: 0,
      totalFilled: 0,
      totalSimulated: 0,
      emptyCount: 0,
      safeCount: 0,
      warningFullCount: 0,
      overloadCount: 0,
    };

    const zonePrefixById = new Map<string, string>();
    const zoneStatsMap = new Map<
      string,
      {
        zoneId: string;
        zoneName: string;
        area: string;
        category: string;
        color: RackZoneColor;
        rackCount: number;
        activeRackCount: number;
        overloadRackCount: number;
        emptyRackCount: number;
        currentQty: number;
        maxCapacity: number;
        defaultMaxCapacity: number;
      }
    >();

    // Seed configured zones first so they always appear in order (scoped by active building)
    for (const z of config.zones) {
      const staticPref =
        z.staticLocations && z.staticLocations.length > 0
          ? z.staticLocations.join(', ')
          : z.prefix || z.zoneName;
      zonePrefixById.set(z.id, String(staticPref || z.zoneName || '').trim());
      if (selectedBuildingId !== 'ALL') {
        const zWh = z.warehouseId || getDefaultWarehouseIdForZone(z);
        if (zWh !== selectedBuildingId) continue;
      }
      zoneStatsMap.set(z.id, {
        zoneId: z.id,
        zoneName: z.zoneName,
        area: z.area,
        category: z.category,
        color: z.color,
        rackCount: 0,
        activeRackCount: 0,
        overloadRackCount: 0,
        emptyRackCount: 0,
        currentQty: 0,
        maxCapacity: 0,
        defaultMaxCapacity: z.defaultMaxCapacity,
      });
    }

    // Dynamic Area accumulator seeded directly from Setup Area (config.customAreas)
    const configuredAreas =
      config.customAreas && config.customAreas.length > 0 ? config.customAreas : DEFAULT_CUSTOM_AREAS;
    const areaStatsMap = new Map<
      string,
      {
        key: string;
        name: string;
        color: RackZoneColor;
        isUnlimited: boolean;
        rackCount: number;
        totalCapacity: number;
        totalFilled: number;
        totalSimulated: number;
        emptyCount: number;
        safeCount: number;
        warningFullCount: number;
        overloadCount: number;
        prefixes: Set<string>;
      }
    >();
    for (const ca of configuredAreas) {
      const aKey = String(ca.name || '').trim().toUpperCase();
      if (!aKey) continue;
      areaStatsMap.set(aKey, {
        key: ca.name,
        name: ca.name,
        color: ca.color || 'blue',
        isUnlimited: Boolean(ca.isUnlimitedCapacity),
        rackCount: 0,
        totalCapacity: 0,
        totalFilled: 0,
        totalSimulated: 0,
        emptyCount: 0,
        safeCount: 0,
        warningFullCount: 0,
        overloadCount: 0,
        prefixes: new Set<string>(),
      });
    }

    for (const s of buildingScopedSlots) {
      // Lokasi Non-Aktif yang masih berisi stok fisik tidak ikut akumulasi kapasitas/utilisasi/%
      if (s.isInactive) continue;
      const isOnProgress = isOnProgressSlot(s);
      const isRak = !isOnProgress && isRakSlot(s);
      const isKoli = !isOnProgress && isKoliSlot(s);
      const isBlokF = !isOnProgress && isBlokFSlot(s);

      const areaUpper = (s.area || '').trim().toUpperCase();
      const lokUpper = (s.lokasi || '').toUpperCase();

      // Dynamic area stats (skip Anomali agar konsisten dengan jumlah lokasi resmi)
      const isCategorizedArea = isOnProgress || isRak || isKoli || isBlokF;
      if (isCategorizedArea && areaUpper && areaUpper !== 'ANOMALI') {
        let aEntry = areaStatsMap.get(areaUpper);
        if (!aEntry) {
          aEntry = {
            key: s.area,
            name: s.area,
            color: s.color || 'slate',
            isUnlimited: Boolean(s.isUnlimitedCapacity || isOnProgress),
            rackCount: 0,
            totalCapacity: 0,
            totalFilled: 0,
            totalSimulated: 0,
            emptyCount: 0,
            safeCount: 0,
            warningFullCount: 0,
            overloadCount: 0,
            prefixes: new Set<string>(),
          };
          areaStatsMap.set(areaUpper, aEntry);
        }
        aEntry.rackCount += 1;
        if (!aEntry.isUnlimited) {
          aEntry.totalCapacity += s.maxCapacity;
        }
        aEntry.totalFilled += s.currentQty;
        aEntry.totalSimulated += s.simulatedQty;
        if (s.status === 'EMPTY') aEntry.emptyCount++;
        else if (s.status === 'SAFE') aEntry.safeCount++;
        else if (s.status === 'WARNING' || s.status === 'FULL') aEntry.warningFullCount++;
        else if (s.status === 'OVERLOAD') aEntry.overloadCount++;

        const shortPref = zonePrefixById.get(s.zoneId) || s.zoneName;
        if (shortPref) aEntry.prefixes.add(shortPref);
      }

      if (isOnProgress) {
        onProgressStats.rackCount += 1;
        onProgressStats.totalFilled += s.currentQty;
        onProgressStats.totalSimulated += s.simulatedQty;
        if (s.status === 'EMPTY') onProgressStats.emptyCount++;
        else onProgressStats.safeCount++;
      } else if (isRak) {
        rakStats.rackCount += 1;
        rakStats.totalCapacity += s.maxCapacity;
        rakStats.totalFilled += s.currentQty;
        rakStats.totalSimulated += s.simulatedQty;

        if (s.status === 'EMPTY') rakStats.emptyCount++;
        else if (s.status === 'SAFE') rakStats.safeCount++;
        else if (s.status === 'WARNING' || s.status === 'FULL') rakStats.warningFullCount++;
        else if (s.status === 'OVERLOAD') rakStats.overloadCount++;
      } else if (isKoli) {
        koliStats.rackCount += 1;
        koliStats.totalCapacity += s.maxCapacity;
        koliStats.totalFilled += s.currentQty;
        koliStats.totalSimulated += s.simulatedQty;

        if (s.status === 'EMPTY') koliStats.emptyCount++;
        else if (s.status === 'SAFE') koliStats.safeCount++;
        else if (s.status === 'WARNING' || s.status === 'FULL') koliStats.warningFullCount++;
        else if (s.status === 'OVERLOAD') koliStats.overloadCount++;

        if (areaUpper === 'KOLIAN' || areaUpper === 'KOLI' || /^[RVZ]-?\d+/i.test(lokUpper)) {
          koliStats.breakdown.kolianFilled += s.currentQty;
        } else if (areaUpper === 'TRANSIT' || /^X-?\d*/i.test(lokUpper) || lokUpper === 'X') {
          koliStats.breakdown.transitFilled += s.currentQty;
        } else if (areaUpper === 'PERBAIKAN' || /^(CC|PMK|DF)-?\d*/i.test(lokUpper) || lokUpper === 'SORTIR') {
          koliStats.breakdown.perbaikanFilled += s.currentQty;
        }
      } else if (isBlokF) {
        blokFStats.rackCount += 1;
        blokFStats.totalCapacity += s.maxCapacity;
        blokFStats.totalFilled += s.currentQty;
        blokFStats.totalSimulated += s.simulatedQty;

        if (s.status === 'EMPTY') blokFStats.emptyCount++;
        else if (s.status === 'SAFE') blokFStats.safeCount++;
        else if (s.status === 'WARNING' || s.status === 'FULL') blokFStats.warningFullCount++;
        else if (s.status === 'OVERLOAD') blokFStats.overloadCount++;
      }

      let zs = zoneStatsMap.get(s.zoneId);
      if (!zs) {
        zs = {
          zoneId: s.zoneId,
          zoneName: s.zoneName,
          area: s.area,
          category: s.category,
          color: s.color,
          rackCount: 0,
          activeRackCount: 0,
          overloadRackCount: 0,
          emptyRackCount: 0,
          currentQty: 0,
          maxCapacity: 0,
          defaultMaxCapacity: s.maxCapacity,
        };
        zoneStatsMap.set(s.zoneId, zs);
      }
      zs.rackCount += 1;
      zs.currentQty += s.currentQty;
      zs.maxCapacity += s.maxCapacity;
      if (s.status === 'EMPTY') zs.emptyRackCount += 1;
      else zs.activeRackCount += 1;
      if (s.status === 'OVERLOAD') zs.overloadRackCount += 1;
    }

    const rakPercent =
      rakStats.totalCapacity > 0 ? Math.round((rakStats.totalFilled / rakStats.totalCapacity) * 100) : 0;
    const koliPercent =
      koliStats.totalCapacity > 0 ? Math.round((koliStats.totalFilled / koliStats.totalCapacity) * 100) : 0;
    const blokFPercent =
      blokFStats.totalCapacity > 0 ? Math.round((blokFStats.totalFilled / blokFStats.totalCapacity) * 100) : 0;

    // Kapasitas Total: konsisten antara Semua Gedung dan per-gedung (Semua Gedung = Gudang 1 + Gudang 2 + Gudang 3)
    const whTotalCapacity =
      rakStats.totalCapacity +
      koliStats.totalCapacity +
      blokFStats.totalCapacity;
    const whTotalFilled =
      rakStats.totalFilled +
      koliStats.totalFilled +
      onProgressStats.totalFilled +
      blokFStats.totalFilled;
    const whTotalSimulated =
      rakStats.totalSimulated +
      koliStats.totalSimulated +
      onProgressStats.totalSimulated +
      blokFStats.totalSimulated;
    const whPercent = whTotalCapacity > 0 ? Math.round((whTotalFilled / whTotalCapacity) * 100) : 0;
    const whOverload =
      rakStats.overloadCount +
      koliStats.overloadCount +
      blokFStats.overloadCount;
    const whWarningFull =
      rakStats.warningFullCount +
      koliStats.warningFullCount +
      blokFStats.warningFullCount;
    const whSafe =
      rakStats.safeCount +
      koliStats.safeCount +
      onProgressStats.safeCount +
      blokFStats.safeCount;
    const whEmpty =
      rakStats.emptyCount +
      koliStats.emptyCount +
      onProgressStats.emptyCount +
      blokFStats.emptyCount;
    const whTotalRacks =
      rakStats.rackCount +
      koliStats.rackCount +
      onProgressStats.rackCount +
      blokFStats.rackCount;

    const areaStatsList = Array.from(areaStatsMap.values())
      .filter((a) => a.rackCount > 0)
      .map((a) => {
        const prefArr = Array.from(a.prefixes);
        const prefLabel =
          prefArr.length > 5
            ? `${prefArr.slice(0, 5).join(', ')} (+${prefArr.length - 5})`
            : prefArr.join(', ');
        return {
          key: a.key,
          name: a.name,
          color: a.color,
          barColor: COLOR_BAR_CLASSES[a.color] || 'bg-indigo-600',
          isUnlimited: a.isUnlimited,
          rackCount: a.rackCount,
          totalCapacity: a.totalCapacity,
          totalFilled: a.totalFilled,
          totalSimulated: a.totalSimulated,
          overallPercent:
            !a.isUnlimited && a.totalCapacity > 0 ? Math.round((a.totalFilled / a.totalCapacity) * 100) : 0,
          emptyCount: a.emptyCount,
          safeCount: a.safeCount,
          warningFullCount: a.warningFullCount,
          overloadCount: a.overloadCount,
          prefixSummary: prefLabel ? `${prefLabel} · ${a.rackCount} lok` : `${a.rackCount} lokasi`,
        };
      });

    // Determine Top KPI active numbers based on selectedArea (100% mengikuti Area pada Setup)
    let activeKpi = {
      totalRacks: whTotalRacks,
      totalCapacity: whTotalCapacity,
      totalFilled: whTotalFilled,
      totalSimulated: whTotalSimulated,
      overallPercent: whPercent,
      emptyCount: whEmpty,
      safeCount: whSafe,
      warningFullCount: whWarningFull,
      overloadCount: whOverload,
    };
    let kpiTitle = activeBuildingMeta
      ? `KAPASITAS ${activeBuildingMeta.shortName.toUpperCase()}`
      : 'KAPASITAS SEMUA GEDUNG';
    const dynamicSubtitleParts = areaStatsList
      .filter((a) => a.totalFilled > 0)
      .map((a) => `${a.name} (${a.totalFilled.toLocaleString('id-ID')} pcs)`);
    let kpiSubtitle =
      dynamicSubtitleParts.length > 0
        ? dynamicSubtitleParts.join(' + ')
        : areaStatsList.length > 0
          ? areaStatsList.map((a) => `${a.name} (${a.rackCount} rak)`).join(' · ')
          : 'Belum ada zona rak terdaftar di gedung ini';

    const selAreaUp = (selectedArea || '').trim().toUpperCase();
    const matchedDynamicArea =
      selAreaUp && selAreaUp !== 'ALL'
        ? areaStatsList.find((a) => a.name.toUpperCase() === selAreaUp)
        : undefined;

    if (matchedDynamicArea) {
      activeKpi = {
        totalRacks: matchedDynamicArea.rackCount,
        totalCapacity: matchedDynamicArea.totalCapacity,
        totalFilled: matchedDynamicArea.totalFilled,
        totalSimulated: matchedDynamicArea.totalSimulated,
        overallPercent: matchedDynamicArea.overallPercent,
        emptyCount: matchedDynamicArea.emptyCount,
        safeCount: matchedDynamicArea.safeCount,
        warningFullCount: matchedDynamicArea.warningFullCount,
        overloadCount: matchedDynamicArea.overloadCount,
      };
      kpiTitle = activeBuildingMeta
        ? `KAPASITAS ${matchedDynamicArea.name.toUpperCase()} — ${activeBuildingMeta.shortName.toUpperCase()}`
        : `KAPASITAS AREA ${matchedDynamicArea.name.toUpperCase()}`;
      kpiSubtitle = matchedDynamicArea.prefixSummary;
    } else if (selAreaUp === 'RAK_ABCD') {
      activeKpi = {
        totalRacks: rakStats.rackCount,
        totalCapacity: rakStats.totalCapacity,
        totalFilled: rakStats.totalFilled,
        totalSimulated: rakStats.totalSimulated,
        overallPercent: rakPercent,
        emptyCount: rakStats.emptyCount,
        safeCount: rakStats.safeCount,
        warningFullCount: rakStats.warningFullCount,
        overloadCount: rakStats.overloadCount,
      };
      kpiTitle = 'KAPASITAS PENYIMPANAN RAK';
      kpiSubtitle = 'Rak Penyimpanan Utama & Custom';
    } else if (selAreaUp === 'KOLI_ALL') {
      activeKpi = {
        totalRacks: koliStats.rackCount,
        totalCapacity: koliStats.totalCapacity,
        totalFilled: koliStats.totalFilled,
        totalSimulated: koliStats.totalSimulated,
        overallPercent: koliPercent,
        emptyCount: koliStats.emptyCount,
        safeCount: koliStats.safeCount,
        warningFullCount: koliStats.warningFullCount,
        overloadCount: koliStats.overloadCount,
      };
      kpiTitle = 'KAPASITAS PENYIMPANAN KOLI';
      kpiSubtitle = 'Penampungan Koli, Transit & Perbaikan';
    } else if (selAreaUp === 'BLOK_F') {
      activeKpi = {
        totalRacks: blokFStats.rackCount,
        totalCapacity: blokFStats.totalCapacity,
        totalFilled: blokFStats.totalFilled,
        totalSimulated: blokFStats.totalSimulated,
        overallPercent: blokFPercent,
        emptyCount: blokFStats.emptyCount,
        safeCount: blokFStats.safeCount,
        warningFullCount: blokFStats.warningFullCount,
        overloadCount: blokFStats.overloadCount,
      };
      kpiTitle = 'KAPASITAS BLOK F';
      kpiSubtitle = 'Studio, Shopee, TikTok, IGlive';
    } else if (selAreaUp === 'ON_PROGRESS') {
      activeKpi = {
        totalRacks: onProgressStats.rackCount,
        totalCapacity: 0,
        totalFilled: onProgressStats.totalFilled,
        totalSimulated: onProgressStats.totalSimulated,
        overallPercent: 0,
        emptyCount: onProgressStats.emptyCount,
        safeCount: onProgressStats.safeCount,
        warningFullCount: 0,
        overloadCount: 0,
      };
      kpiTitle = 'STOK VIRTUAL ONPROGRESS';
      kpiSubtitle = 'NEW & BIS · Tanpa Batas Kapasitas';
    }

    const filteredZonesList = Array.from(zoneStatsMap.values()).filter((z) => {
      if (z.rackCount <= 0) return false;
      if (!selAreaUp || selAreaUp === 'ALL') return true;
      if (selAreaUp === 'RAK_ABCD') return z.area.toUpperCase() === 'WAREHOUSE' || z.area.toUpperCase() === 'AKSESORIS';
      if (selAreaUp === 'KOLI_ALL') {
        const au = z.area.toUpperCase();
        return au === 'KOLIAN' || au === 'KOLI' || au === 'TRANSIT' || au === 'PERBAIKAN';
      }
      if (selAreaUp === 'BLOK_F') return z.area.toUpperCase() === 'BLOK F';
      if (selAreaUp === 'ON_PROGRESS') return z.area.toUpperCase() === 'ONPROGRESS';
      return z.area.toUpperCase() === selAreaUp;
    });

    return {
      totalRacks: activeKpi.totalRacks,
      totalCapacity: activeKpi.totalCapacity,
      totalFilled: activeKpi.totalFilled,
      totalSimulated: activeKpi.totalSimulated,
      overallPercent: activeKpi.overallPercent,
      emptyCount: activeKpi.emptyCount,
      safeCount: activeKpi.safeCount,
      warningFullCount: activeKpi.warningFullCount,
      overloadCount: activeKpi.overloadCount,
      kpiTitle,
      kpiSubtitle,
      areas: areaStatsList,
      warehouseTotal: {
        totalRacks: whTotalRacks,
        rackCount: whTotalRacks,
        totalCapacity: whTotalCapacity,
        totalFilled: whTotalFilled,
        totalSimulated: whTotalSimulated,
        overallPercent: whPercent,
        emptyCount: whEmpty,
        safeCount: whSafe,
        warningFullCount: whWarningFull,
        overloadCount: whOverload,
      },
      rak: {
        ...rakStats,
        overallPercent: rakPercent,
      },
      koli: {
        ...koliStats,
        overallPercent: koliPercent,
      },
      blokF: {
        ...blokFStats,
        overallPercent: blokFPercent,
      },
      onProgress: {
        ...onProgressStats,
        overallPercent: 0,
      },
      // Backward compatibility aliases
      abcd: {
        totalRacks: rakStats.rackCount,
        totalCapacity: rakStats.totalCapacity,
        totalFilled: rakStats.totalFilled,
        overallPercent: rakPercent,
        emptyCount: rakStats.emptyCount,
        safeCount: rakStats.safeCount,
        warningFullCount: rakStats.warningFullCount,
        overloadCount: rakStats.overloadCount,
      },
      kolian: {
        totalFilled: koliStats.breakdown.kolianFilled,
        totalCapacity: koliStats.totalCapacity,
        rackCount: koliStats.rackCount,
        overloadCount: koliStats.overloadCount,
      },
      transit: {
        totalFilled: koliStats.breakdown.transitFilled,
        totalCapacity: koliStats.totalCapacity,
        rackCount: koliStats.rackCount,
        overloadCount: koliStats.overloadCount,
      },
      perbaikan: {
        totalFilled: koliStats.breakdown.perbaikanFilled,
        totalCapacity: koliStats.totalCapacity,
        rackCount: koliStats.rackCount,
        overloadCount: koliStats.overloadCount,
      },
      zones: filteredZonesList,
    };
  }, [
    buildingScopedSlots,
    selectedBuildingId,
    activeBuildingMeta,
    config.zones,
    config.customAreas,
    selectedArea,
    simulationMoves.length,
    isRakSlot,
    isKoliSlot,
    isBlokFSlot,
    isOnProgressSlot,
  ]);

  // Distinct Areas & Categories for Filter
  const availableAreas = useMemo(() => {
    const set = new Set<string>();
    for (const s of buildingScopedSlots) {
      if (s.area) set.add(s.area);
    }
    return Array.from(set);
  }, [buildingScopedSlots]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const s of buildingScopedSlots) {
      if (s.category) set.add(s.category);
    }
    return Array.from(set);
  }, [buildingScopedSlots]);

  // Filtered Racks
  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const selAreaUp = (selectedArea || '').toUpperCase();

    return buildingScopedSlots.filter((s) => {
      const isOnProgress = isOnProgressSlot(s);
      const isRak = !isOnProgress && isRakSlot(s);
      const isKoli = !isOnProgress && isKoliSlot(s);
      const isBlokF = !isOnProgress && isBlokFSlot(s);

      if (selAreaUp === 'RAK_ABCD') {
        if (!isRak) return false;
      } else if (selAreaUp === 'KOLI_ALL') {
        if (!isKoli) return false;
      } else if (selAreaUp === 'BLOK_F') {
        if (!isBlokF) return false;
      } else if (selAreaUp === 'ON_PROGRESS') {
        if (!isOnProgress) return false;
      } else if (selAreaUp === 'ALL') {
        // Konsisten dengan summaryStats: kecualikan lokasi Anomali tak terkategori kecuali difilter langsung per zona
        if (selectedZoneId === 'ALL' && !isRak && !isKoli && !isOnProgress && !isBlokF) {
          return false;
        }
      } else if (selectedArea) {
        if ((s.area || '').trim().toUpperCase() !== selAreaUp) return false;
      }

      if (selectedZoneId !== 'ALL' && s.zoneId !== selectedZoneId) return false;
      if (selectedCategory !== 'ALL' && s.category.toUpperCase() !== selectedCategory.toUpperCase()) {
        return false;
      }

      const activeStatus = simulationMoves.length > 0 ? s.simulatedStatus : s.status;
      if (statusFilter === 'OVERLOAD' && activeStatus !== 'OVERLOAD') return false;
      if (statusFilter === 'WARNING_FULL' && activeStatus !== 'WARNING' && activeStatus !== 'FULL') {
        return false;
      }
      if (statusFilter === 'SAFE' && activeStatus !== 'SAFE') return false;
      if (statusFilter === 'EMPTY' && activeStatus !== 'EMPTY') return false;

      if (q) {
        const hit =
          partialSearchMatch(q, s.lokasi, s.category, s.area) ||
          s.items.some((it) => partialSearchMatch(q, it.sku, it.nama_produk, it.size, s.lokasi));
        if (!hit) return false;
      }

      return true;
    });
  }, [
    buildingScopedSlots,
    selectedBuildingId,
    selectedArea,
    selectedZoneId,
    selectedCategory,
    statusFilter,
    searchQuery,
    simulationMoves.length,
    isRakSlot,
    isKoliSlot,
    isBlokFSlot,
    isOnProgressSlot,
  ]);

  const filteredFilledSlots = useMemo(
    () => filteredSlots.filter((s) => s.currentQty > 0),
    [filteredSlots]
  );

  const filteredEmptyTargetSlots = useMemo(
    () => filteredSlots.filter((s) => s.currentQty === 0 && isReplenishTargetSlot(s)),
    [filteredSlots]
  );

  // Multi-select summary statistics
  const selectedMultiStats = useMemo(() => {
    let totalQty = 0;
    let totalSkuCount = 0;
    let filledRackCount = 0;
    let emptyRackCount = 0;
    const allSelectedList: string[] = [];
    const filledSelectedList: string[] = [];
    const putawayEligibleList: string[] = [];
    const replenishEligibleList: string[] = [];
    const safeCapPercent = config.safeOccupancyCapPercent ?? 75;

    for (const loc of selectedMultiLocs) {
      allSelectedList.push(loc);
      const slot = slotByLokasi.get(loc);
      if (!slot) continue;
      const upperLoc = slot.lokasi.toUpperCase();

      if (slot.currentQty > 0) {
        filledRackCount += 1;
        totalQty += slot.currentQty;
        totalSkuCount += slot.skuCount;
        filledSelectedList.push(loc);
        if (isPutawayEligibleSource(slot.area, slot.lokasi)) {
          putawayEligibleList.push(slot.lokasi);
        }
      } else {
        emptyRackCount += 1;
      }

      if (isReplenishTargetSlot(slot)) {
        const safeCap = getSafeTargetCapacity(slot.maxCapacity, safeCapPercent);
        const reservedDest = reservedDestQtyMap.get(upperLoc) || 0;
        if (slot.currentQty === 0 || slot.simulatedQty + reservedDest < safeCap) {
          replenishEligibleList.push(slot.lokasi);
        }
      }
    }

    return {
      rackCount: allSelectedList.length,
      filledRackCount,
      emptyRackCount,
      totalQty,
      totalSkuCount,
      allSelectedList,
      filledSelectedList,
      putawayEligibleList,
      replenishEligibleList,
    };
  }, [selectedMultiLocs, slotByLokasi, config.safeOccupancyCapPercent, reservedDestQtyMap]);

  // Clear multi-selection cleanly after external stock reset / relocation completes
  useEffect(() => {
    const handleClearOnStockReset = () => {
      setSelectedMultiLocs(new Set());
      setLastMultiClickedLoc(null);
      setIsMultiSelectMode(false);
    };
    window.addEventListener('wms_stock_updated', handleClearOnStockReset);
    return () => window.removeEventListener('wms_stock_updated', handleClearOnStockReset);
  }, []);

  const handleToggleMultiRack = useCallback(
    (lokasi: string, shiftKey: boolean = false) => {
      const upperLoc = lokasi.toUpperCase();
      setIsMultiSelectMode(true);
      setSelectedMultiLocs((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastMultiClickedLoc) {
          const startIdx = filteredSlots.findIndex(
            (s) => s.lokasi.toUpperCase() === lastMultiClickedLoc.toUpperCase()
          );
          const endIdx = filteredSlots.findIndex(
            (s) => s.lokasi.toUpperCase() === upperLoc
          );
          if (startIdx !== -1 && endIdx !== -1) {
            const lo = Math.min(startIdx, endIdx);
            const hi = Math.max(startIdx, endIdx);
            for (let i = lo; i <= hi; i++) {
              next.add(filteredSlots[i].lokasi.toUpperCase());
            }
            return next;
          }
        }
        if (next.has(upperLoc)) {
          next.delete(upperLoc);
        } else {
          next.add(upperLoc);
        }
        return next;
      });
      setLastMultiClickedLoc(upperLoc);
    },
    [filteredSlots, lastMultiClickedLoc]
  );

  const handleSelectAllFiltered = useCallback(() => {
    setIsMultiSelectMode(true);
    setSelectedMultiLocs((prev) => {
      const next = new Set(prev);
      for (const s of filteredSlots) {
        next.add(s.lokasi.toUpperCase());
      }
      return next;
    });
  }, [filteredSlots]);

  const handleSelectFilledFiltered = useCallback(() => {
    setIsMultiSelectMode(true);
    setSelectedMultiLocs((prev) => {
      const next = new Set(prev);
      for (const s of filteredFilledSlots) {
        next.add(s.lokasi.toUpperCase());
      }
      return next;
    });
  }, [filteredFilledSlots]);

  const handleSelectEmptyFiltered = useCallback(() => {
    setIsMultiSelectMode(true);
    setSelectedMultiLocs((prev) => {
      const next = new Set(prev);
      for (const s of filteredEmptyTargetSlots) {
        next.add(s.lokasi.toUpperCase());
      }
      return next;
    });
  }, [filteredEmptyTargetSlots]);

  const handleClearMultiSelection = useCallback(() => {
    setSelectedMultiLocs(new Set());
    setLastMultiClickedLoc(null);
  }, []);

  const handleExitMultiSelectMode = useCallback(() => {
    setSelectedMultiLocs(new Set());
    setLastMultiClickedLoc(null);
    setIsMultiSelectMode(false);
  }, []);

  const handleOpenMultiPurge = useCallback(
    (locationsOverride?: string[]) => {
      if (!userIsSuperadmin) {
        onNotify?.('Fitur Kosongkan Rak (Reset 0) hanya dapat digunakan oleh Superadmin.', 'warning');
        return;
      }
      const targets =
        locationsOverride && locationsOverride.length > 0
          ? locationsOverride
          : selectedMultiStats.allSelectedList;
      if (targets.length === 0) {
        onNotify?.('Pilih minimal 1 rak terlebih dahulu untuk dikosongkan.', 'warning');
        return;
      }
      window.dispatchEvent(
        new CustomEvent('wms_open_location_purge', {
          detail: { locations: targets },
        })
      );
    },
    [userIsSuperadmin, selectedMultiStats.allSelectedList, onNotify]
  );

  const handleOpenMultiRelocation = useCallback(() => {
    const filledLocs = selectedMultiStats.filledSelectedList;
    if (filledLocs.length === 0) {
      onNotify?.('Tidak ada stok fisik (> 0 pcs) pada rak yang dipilih untuk direlokasi.', 'warning');
      return;
    }
    if (filledLocs.length === 1) {
      setRelocationInitialFromLocations([]);
      setRelocationInitialFromLoc(filledLocs[0]);
    } else {
      setRelocationInitialFromLoc('');
      setRelocationInitialFromLocations(filledLocs);
    }
    setIsRelocationModalOpen(true);
  }, [selectedMultiStats.filledSelectedList, onNotify]);

  // Nearby empty/available recommendations for selected rack
  const recommendedRacks = useMemo(() => {
    if (!selectedSlot) return [];
    return getRecommendedNearbyRacks(selectedSlot, allSlots, 6);
  }, [selectedSlot, allSlots]);

  const parsedSingleOverrideLocs = useMemo(
    () => parseRackLocationsExpression(singleOverrideLoc),
    [singleOverrideLoc]
  );

  // Handlers for saving capacity changes
  const handleSaveBatchRackOverrides = async (
    locations: string[],
    maxCapacity: number,
    category?: string,
    area?: string,
    notes?: string
  ) => {
    const cleanLocs = Array.from(
      new Set(locations.map((l) => l.trim().toUpperCase()).filter(Boolean))
    );
    if (cleanLocs.length === 0 || maxCapacity <= 0) {
      onNotify?.('Minimal 1 kode rak dan kapasitas maksimal (> 0) wajib diisi.', 'warning');
      return;
    }
    setIsSavingConfig(true);
    try {
      const nextOverrides = { ...config.overrides };
      for (const cleanLoc of cleanLocs) {
        nextOverrides[cleanLoc] = {
          lokasi: cleanLoc,
          maxCapacity: Math.round(maxCapacity),
          category: category?.trim() || undefined,
          area: area?.trim() || undefined,
          notes: notes?.trim() || undefined,
        };
      }
      const nextConfig: RackCapacityConfig = {
        ...config,
        overrides: nextOverrides,
      };
      const saved = await persistRackCapacityConfig(
        nextConfig,
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      setInlineEditingLoc(null);
      onNotify?.(
        cleanLocs.length === 1
          ? `Kapasitas rak ${cleanLocs[0]} disimpan (${maxCapacity} pcs).`
          : `Kapasitas ${cleanLocs.length} rak (${cleanLocs[0]}..${cleanLocs[cleanLocs.length - 1]}) disimpan (${maxCapacity} pcs).`,
        'success'
      );
    } catch {
      onNotify?.('Tersimpan secara lokal, namun gagal sinkron ke server.', 'warning');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveSingleRackOverride = async (
    lokasi: string,
    maxCapacity: number,
    category?: string,
    area?: string,
    notes?: string
  ) => {
    const cleanLoc = lokasi.trim().toUpperCase();
    if (!cleanLoc || maxCapacity <= 0) {
      onNotify?.('Lokasi dan kapasitas maksimal (> 0) wajib diisi.', 'warning');
      return;
    }
    setIsSavingConfig(true);
    try {
      const nextOverrides = {
        ...config.overrides,
        [cleanLoc]: {
          lokasi: cleanLoc,
          maxCapacity: Math.round(maxCapacity),
          category: category?.trim() || undefined,
          area: area?.trim() || undefined,
          notes: notes?.trim() || undefined,
        },
      };
      const nextConfig: RackCapacityConfig = {
        ...config,
        overrides: nextOverrides,
      };
      const saved = await persistRackCapacityConfig(
        nextConfig,
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      setInlineEditingLoc(null);
      onNotify?.(`Kapasitas rak ${cleanLoc} disimpan (${maxCapacity} pcs).`, 'success');
    } catch {
      onNotify?.('Tersimpan secara lokal, namun gagal sinkron ke server.', 'warning');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const syncUnitSetupFieldsForZone = (zoneId: string, zonesList: RackZoneRule[]) => {
    const z = zonesList.find((item) => item.id === zoneId);
    if (!z) return;
    setUnitSetupZoneId(z.id);
    setUnitSetupLevels(z.levelsPerUnit || 4);
    setUnitSetupCols(z.defaultColumnsPerUnit === 3 ? 3 : 4);
    setUnitSetupOrder(z.tierOrder || 'TOP_TO_BOTTOM');
    setUnitSetupKoliPrefix(getDefaultOverheadKoliPrefix(z));
    setUnitSetupKoliCap(z.overheadKoliDefaultCapacity || 50);
  };

  const handleOpenSetupModal = (initialSetupTab?: SetupTab, focusZoneId?: string) => {
    const normalized = normalizeAndMigrateRackConfig(config);
    const clonedZones = normalized.zones.map((z) => ({ ...z }));
    setDraftZones(clonedZones);
    setDraftRackUnits(
      (normalized.rackUnits || []).map((u) => ({
        ...u,
        tierLocations: [...u.tierLocations],
        overheadKoliLocations: [...u.overheadKoliLocations],
      }))
    );
    setDraftBuildings(
      (normalized.buildings || DEFAULT_WAREHOUSE_BUILDINGS).map((b) => ({
        ...b,
        floorLabels: [...b.floorLabels],
      }))
    );
    const firstRackZone =
      (focusZoneId && clonedZones.find((z) => z.id === focusZoneId)) ||
      clonedZones.find((z) => resolveZoneStorageType(z) === 'RACK') ||
      clonedZones[0];
    if (firstRackZone) {
      syncUnitSetupFieldsForZone(firstRackZone.id, clonedZones);
    }
    if (initialSetupTab) setSetupTab(initialSetupTab);
    setIsSetupModalOpen(true);
  };

  const handleAutoGenerateZoneUnits = () => {
    const zIdx = draftZones.findIndex((z) => z.id === unitSetupZoneId);
    if (zIdx === -1) return;
    const targetZone = draftZones[zIdx];
    const cleanPrefix = unitSetupKoliPrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const updatedZone: RackZoneRule = {
      ...targetZone,
      storageType: 'RACK',
      levelsPerUnit: Math.max(1, Math.min(8, Number(unitSetupLevels) || 4)),
      defaultColumnsPerUnit: unitSetupCols,
      tierOrder: unitSetupOrder,
      overheadKoliPrefix: cleanPrefix || getDefaultOverheadKoliPrefix(targetZone),
      overheadKoliDefaultCapacity: Math.max(1, Number(unitSetupKoliCap) || 50),
    };
    const nextZones = [...draftZones];
    nextZones[zIdx] = updatedZone;
    setDraftZones(nextZones);

    const existingForZone = draftRackUnits.filter((u) => u.zoneId === updatedZone.id);
    const generated = buildAutoRackUnitsForZone(updatedZone, existingForZone, {
      levelsPerUnit: updatedZone.levelsPerUnit,
      defaultColumns: updatedZone.defaultColumnsPerUnit,
      tierOrder: updatedZone.tierOrder,
      overheadKoliPrefix: updatedZone.overheadKoliPrefix,
    });
    const otherUnits = draftRackUnits.filter((u) => u.zoneId !== updatedZone.id);
    setDraftRackUnits([...otherUnits, ...generated]);
    onNotify?.(
      `Berhasil menyusun ${generated.length} unit rak untuk ${updatedZone.zoneName} (${unitSetupCols} sekat/rak).`,
      'info'
    );
  };

  const handleSaveRackUnitsConfig = async () => {
    setIsSavingConfig(true);
    try {
      const zIdx = draftZones.findIndex((z) => z.id === unitSetupZoneId);
      const nextZones = [...draftZones];
      if (zIdx !== -1) {
        const cleanPrefix = unitSetupKoliPrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        nextZones[zIdx] = {
          ...nextZones[zIdx],
          storageType: 'RACK',
          levelsPerUnit: Math.max(1, Math.min(8, Number(unitSetupLevels) || 4)),
          defaultColumnsPerUnit: unitSetupCols,
          tierOrder: unitSetupOrder,
          overheadKoliPrefix: cleanPrefix || getDefaultOverheadKoliPrefix(nextZones[zIdx]),
          overheadKoliDefaultCapacity: Math.max(1, Number(unitSetupKoliCap) || 50),
        };
      }
      const nextConfig: RackCapacityConfig = {
        ...config,
        buildings: draftBuildings,
        zones: nextZones,
        rackUnits: draftRackUnits,
      };
      const saved = await persistRackCapacityConfig(
        nextConfig,
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      setIsSetupModalOpen(false);
      onNotify?.('Susunan unit rak & mapping Koli atas berhasil disimpan ke database!', 'success');
    } catch {
      onNotify?.('Konfigurasi unit rak disimpan di perangkat lokal.', 'warning');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveBulkZones = async () => {
    setIsSavingConfig(true);
    try {
      const nextConfig: RackCapacityConfig = {
        ...config,
        buildings: draftBuildings,
        zones: draftZones,
      };
      const saved = await persistRackCapacityConfig(
        nextConfig,
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      setIsSetupModalOpen(false);
      onNotify?.('Konfigurasi gudang, penempatan prefix & kapasitas rak berhasil diperbarui!', 'success');
    } catch {
      onNotify?.('Konfigurasi disimpan di perangkat lokal.', 'warning');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveBuildingsConfig = async () => {
    setIsSavingConfig(true);
    try {
      const nextConfig: RackCapacityConfig = {
        ...config,
        buildings: draftBuildings,
        zones: draftZones,
      };
      const saved = await persistRackCapacityConfig(
        nextConfig,
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      setIsSetupModalOpen(false);
      onNotify?.('Daftar gedung/ruko & penempatan prefix berhasil disimpan!', 'success');
    } catch {
      onNotify?.('Pengaturan gedung disimpan di perangkat lokal.', 'warning');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleAddBuilding = async () => {
    const name = newBldName.trim();
    if (!name) {
      onNotify?.('Nama gedung / ruko wajib diisi.', 'warning');
      return;
    }
    const shortName = newBldShortName.trim() || name;
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20);
    const id = `gudang_${slug || Date.now()}_${Date.now().toString(36).slice(-4)}`;
    const floorsCount = Math.max(1, Math.min(8, Number(newBldFloorsCount) || 4));
    const widthMult = newBldWidthMult === 2 ? 2 : 1;
    const newBld: WarehouseBuilding = {
      id,
      name,
      shortName,
      rukoCount: Math.max(1, Number(newBldRukoCount) || widthMult),
      widthMultiplier: widthMult,
      floorsCount,
      floorLabels: Array.from({ length: floorsCount }, (_, i) => `Lantai ${i + 1}`),
      description:
        newBldDesc.trim() ||
        `${Math.max(1, Number(newBldRukoCount) || 1)}× Ruko (${floorsCount} Lantai, lebar ${widthMult * 4}m)`,
      docKey: `warehouse_3d_layout_${id}`,
      storageKey: `wms3d_${id}`,
    };
    const nextBuildings = [...draftBuildings, newBld];
    setDraftBuildings(nextBuildings);
    setNewBldName('');
    setNewBldShortName('');
    setNewBldDesc('');
    setNewBldRukoCount(1);
    setNewBldWidthMult(1);
    setNewBldFloorsCount(4);

    setIsSavingConfig(true);
    try {
      const saved = await persistRackCapacityConfig(
        { ...config, buildings: nextBuildings, zones: draftZones },
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      onNotify?.(`"${shortName}" berhasil ditambahkan dan disimpan permanen!`, 'success');
    } catch (err: any) {
      onNotify?.(`Gagal menyimpan "${shortName}" ke server: ${err?.message || String(err)}`, 'error');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveEvacuationRule = async (ruleToSave: AbcdToKoliRuleConfig) => {
    setIsSavingConfig(true);
    try {
      const nextConfig: RackCapacityConfig = {
        ...config,
        evacuationRule: ruleToSave,
        refillTriggerThreshold: config.refillTriggerThreshold ?? 3,
        safeOccupancyCapPercent: config.safeOccupancyCapPercent ?? 75,
        consolidationDistanceThreshold: config.consolidationDistanceThreshold ?? 3,
        refillMaxPerSkuAbcd: config.refillMaxPerSkuAbcd ?? 12,
      };
      const saved = await persistRackCapacityConfig(
        nextConfig,
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      setEvacRule(ruleToSave);
      onNotify?.(
        `Pengaturan buffer, refill & konsolidasi tersimpan ke database! (Refill ≤ ${nextConfig.refillTriggerThreshold} pcs, Plafon Aman ${nextConfig.safeOccupancyCapPercent}%, Toleransi Jarak ${nextConfig.consolidationDistanceThreshold} rak)`,
        'success'
      );
    } catch {
      onNotify?.('Pengaturan disimpan di penyimpanan lokal.', 'warning');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleAddCustomZone = async () => {
    const category = newZoneCat.trim() || 'Umum';
    const targetWh = newZoneWarehouseId || 'gudang_1';
    let newRule: RackZoneRule;

    if (newZoneMode === 'STATIC') {
      const staticLocs = newZoneStaticText
        .split(/[,;\n]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      if (staticLocs.length === 0) {
        onNotify?.('Isi minimal 1 kode lokasi statis (misal: OFFICE, STUDIO2).', 'warning');
        return;
      }
      const primaryPrefix = staticLocs[0];
      const zoneName = newZoneName.trim() || `${primaryPrefix}${staticLocs.length > 1 ? ` (+${staticLocs.length - 1})` : ''}`;
      newRule = {
        id: `zone_custom_${Date.now()}`,
        area: newZoneArea.trim() || 'Warehouse',
        zoneName,
        prefix: primaryPrefix,
        startNum: 0,
        endNum: 0,
        padLength: 0,
        staticLocations: staticLocs,
        category,
        defaultMaxCapacity: Math.max(1, newZoneCap),
        color: newZoneColor,
        warehouseId: targetWh,
      };
    } else {
      const prefix = newZonePrefix.trim().toUpperCase();
      if (!prefix) {
        onNotify?.('Prefix kode rak (misal: E, F, G, H) wajib diisi.', 'warning');
        return;
      }
      const zoneName =
        newZoneName.trim() ||
        `Lokasi ${prefix} (${prefix}${String(newZoneStart).padStart(newZonePad, '0')} - ${prefix}${String(newZoneEnd).padStart(newZonePad, '0')})`;
      newRule = {
        id: `zone_custom_${Date.now()}`,
        area: newZoneArea.trim() || 'Warehouse',
        zoneName,
        prefix,
        startNum: Math.max(1, newZoneStart),
        endNum: Math.max(newZoneStart, newZoneEnd),
        padLength: Math.max(0, Math.min(4, newZonePad)),
        category,
        defaultMaxCapacity: Math.max(1, newZoneCap),
        color: newZoneColor,
        warehouseId: targetWh,
      };
    }

    const nextZones = [...config.zones, newRule];
    setDraftZones(nextZones);
    setIsSavingConfig(true);
    try {
      const saved = await persistRackCapacityConfig(
        { ...config, buildings: draftBuildings, zones: nextZones },
        session?.name || session?.username || 'Admin'
      );
      setConfig(saved);
      setNewZoneName('');
      setNewZonePrefix('');
      setNewZoneStaticText('');
      setSetupTab('ZONES');
      onNotify?.(`Zona baru "${newRule.zoneName}" berhasil ditambahkan & disimpan permanen!`, 'success');
    } catch (err: any) {
      onNotify?.(`Gagal menyimpan zona ke server: ${err?.message || String(err)}`, 'error');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleResetDefaultConfig = async () => {
    const def = getDefaultRackCapacityConfig();
    setDraftZones(def.zones);
    const saved = await persistRackCapacityConfig(
      def,
      session?.name || session?.username || 'Admin'
    );
    setConfig(saved);
    onNotify?.('Pengaturan kapasitas dikembalikan ke standar default (A001-E050).', 'info');
  };

  // Summary of SKUs in Koli (R, V, Z) qualifying for refill to ABCD (stock in ABCD <= refillTriggerThreshold)
  const koliRefillSummary = useMemo(
    () =>
      getKoliToAbcdRefillSummary(
        allSlots,
        simulationMoves,
        config.refillTriggerThreshold ?? 3
      ),
    [allSlots, simulationMoves, config.refillTriggerThreshold]
  );

  // Summary of SKUs scattered across distant racks in ABCD (> consolidationDistanceThreshold)
  const scatteredSkuSummary = useMemo(
    () =>
      getScatteredSkuSummary(
        allSlots,
        simulationMoves,
        config.consolidationDistanceThreshold ?? 3
      ),
    [allSlots, simulationMoves, config.consolidationDistanceThreshold]
  );

  // Summary of excess items in ABCD qualifying for evacuation/storage into Koli
  const abcdToKoliSummary = useMemo(
    () => getAbcdToKoliEvacuationSummary(allSlots, simulationMoves, evacRule),
    [allSlots, simulationMoves, evacRule]
  );

  // Group recommendation moves by route (fromLokasi -> toLokasi) to prevent picker confusion
  const groupedRecommendationRoutes = useMemo(() => {
    const map = new Map<
      string,
      {
        routeKey: string;
        fromLokasi: string;
        toLokasi: string;
        totalPcs: number;
        items: SimulationMove[];
      }
    >();
    for (const m of simulationMoves) {
      const key = `${m.fromLokasi}__${m.toLokasi}`;
      let group = map.get(key);
      if (!group) {
        group = {
          routeKey: key,
          fromLokasi: m.fromLokasi,
          toLokasi: m.toLokasi,
          totalPcs: 0,
          items: [],
        };
        map.set(key, group);
      }
      group.totalPcs += m.qty;
      group.items.push(m);
    }
    return Array.from(map.values());
  }, [simulationMoves]);

  const recommendationSummary = useMemo(() => {
    const fromSet = new Set<string>();
    const toSet = new Set<string>();
    const skuSet = new Set<string>();
    let totalPcs = 0;
    for (const m of simulationMoves) {
      fromSet.add(m.fromLokasi);
      toSet.add(m.toLokasi);
      skuSet.add(m.sku);
      totalPcs += m.qty;
    }
    return {
      totalMoves: simulationMoves.length,
      uniqueSkus: skuSet.size,
      totalPcs,
      uniqueFromRacks: fromSet.size,
      uniqueToRacks: toSet.size,
    };
  }, [simulationMoves]);

  const sjDocumentNumber = useMemo(() => {
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const hm = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    return `SJ-RKP-${ymd}-${hm}`;
  }, [simulationMoves.length]);

  // Recommendation Handlers
  const handleAddSimulationMove = () => {
    const from = simFromLoc.trim().toUpperCase();
    const to = simToLoc.trim().toUpperCase();
    const qty = Math.max(1, Math.round(simQty));
    if (!from || !to || from === to) {
      onNotify?.('Pilih rak asal dan rak tujuan yang berbeda.', 'warning');
      return;
    }

    const srcSlot = slotByLokasi.get(from);
    const dstSlot = slotByLokasi.get(to);

    // Enforce operational separation: Blok F (SHOPEE, TIKTOK, STUDIO) & Perbaikan cannot be mixed with ABCD/Koli/X
    const srcExcluded = isExcludedFromWarehouseRelocation(srcSlot?.area || '', from);
    const dstExcluded = isExcludedFromWarehouseRelocation(dstSlot?.area || '', to);
    if (srcExcluded !== dstExcluded) {
      onNotify?.(
        `Perhatian: Lokasi ${from} dan ${to} berbeda fungsi operasional (Blok F / Perbaikan tidak boleh disamakan dengan Gudang A–E / Koli / Transit).`,
        'warning'
      );
      return;
    }

    const rawSku = simSku.trim().toUpperCase();
    const matchedItem =
      (rawSku ? srcSlot?.items.find((i) => i.sku.toUpperCase() === rawSku) : undefined) ||
      srcSlot?.items[0];
    const finalSku = rawSku || matchedItem?.sku || 'BARANG-CAMPURAN';
    const catInfo = catalogMap.get(finalSku);

    const resolvedName =
      (catInfo?.nama_produk && catInfo.nama_produk !== finalSku ? catInfo.nama_produk : '') ||
      (matchedItem?.nama_produk && matchedItem.nama_produk !== finalSku
        ? matchedItem.nama_produk
        : '') ||
      catInfo?.nama_produk ||
      matchedItem?.nama_produk ||
      finalSku;

    const resolvedSize =
      (catInfo?.size && catInfo.size !== '-' ? catInfo.size : '') ||
      (matchedItem?.size && matchedItem.size !== '-' ? matchedItem.size : '') ||
      (extractSizeFromSku(finalSku) !== '-' ? extractSizeFromSku(finalSku) : '-') ||
      '-';

    const move: SimulationMove = {
      id: `sim_${Date.now()}`,
      fromLokasi: from,
      toLokasi: to,
      sku: finalSku,
      nama_produk: resolvedName,
      size: resolvedSize,
      category: dstSlot?.category || srcSlot?.category || catInfo?.kategori || 'Umum',
      moveType: 'MANUAL',
      qty,
      createdAt: new Date().toISOString(),
    };

    setSimulationMoves((prev) => [...prev, move]);
    onNotify?.(
      `Rekomendasi pindah ${qty} pcs ${resolvedName} (Size ${resolvedSize}) dari ${from} ke ${to} ditambahkan.`,
      'info'
    );
  };

  const handleGenerateKoliRefill = () => {
    const triggerThreshold = config.refillTriggerThreshold ?? 3;
    const safePercent = config.safeOccupancyCapPercent ?? 75;
    const maxPerSku = config.refillMaxPerSkuAbcd ?? 12;

    const generated = generateConsolidatedKoliRefillMoves(
      allSlots,
      catalogMap,
      simulationMoves,
      20,
      triggerThreshold,
      safePercent,
      maxPerSku,
      velocityMap,
      slowMovingWindowDays
    );
    if (generated.length === 0) {
      onNotify?.(
        `Tidak ditemukan SKU di Rak Koli (R/V/Z) dengan stok di Rak Utama ≤ ${triggerThreshold} pcs, atau seluruh rekomendasi sudah masuk antrean.`,
        'info'
      );
      return;
    }
    const fromRacks = new Set(generated.map((m) => m.fromLokasi)).size;
    const toRacks = new Set(generated.map((m) => m.toLokasi)).size;
    const totalPcs = generated.reduce((acc, m) => acc + m.qty, 0);
    setSimulationMoves((prev) => [...prev, ...generated]);
    setIsSimPanelOpen(true);
    onNotify?.(
      `Berhasil menyusun ${generated.length} SKU (${totalPcs} pcs) Refill dari ${fromRacks} Rak Koli → dialokasikan ke ${toRacks} Rak Utama (Plafon Aman ${safePercent}%, Slow Moving ${slowMovingWindowDays} hr)!`,
      'success'
    );
  };

  const handleGenerateOverloadRelocation = () => {
    const safePercent = config.safeOccupancyCapPercent ?? 75;
    const generated = generateConsolidatedOverloadMoves(
      allSlots,
      catalogMap,
      simulationMoves,
      safePercent,
      velocityMap,
      slowMovingWindowDays
    );
    if (generated.length === 0) {
      onNotify?.(
        'Tidak ada Rak Utama yang sedang Overload (>100%) atau seluruh kelebihan sudah masuk rekomendasi.',
        'info'
      );
      return;
    }
    const fromRacks = new Set(generated.map((m) => m.fromLokasi)).size;
    const toRacks = new Set(generated.map((m) => m.toLokasi)).size;
    const totalPcs = generated.reduce((acc, m) => acc + m.qty, 0);
    setSimulationMoves((prev) => [...prev, ...generated]);
    setIsSimPanelOpen(true);
    onNotify?.(
      `Berhasil menyusun rekomendasi rapikan ${fromRacks} Rak Overload (${totalPcs} pcs) → dialokasikan ke ${toRacks} Rak tujuan (Plafon Aman ${safePercent}%)!`,
      'success'
    );
  };

  const handleGenerateSkuConsolidation = () => {
    const distanceThreshold = config.consolidationDistanceThreshold ?? 3;
    const safePercent = config.safeOccupancyCapPercent ?? 75;

    const generated = generateConsolidatedSkuScatteredMoves(
      allSlots,
      catalogMap,
      simulationMoves,
      distanceThreshold,
      safePercent,
      25
    );
    if (generated.length === 0) {
      onNotify?.(
        `Tidak ditemukan SKU di Rak A–E yang tersebar berjauhan (> ${distanceThreshold} rak), atau seluruhnya sudah masuk daftar rekomendasi.`,
        'info'
      );
      return;
    }
    const fromRacks = new Set(generated.map((m) => m.fromLokasi)).size;
    const toRacks = new Set(generated.map((m) => m.toLokasi)).size;
    const totalPcs = generated.reduce((acc, m) => acc + m.qty, 0);
    setSimulationMoves((prev) => [...prev, ...generated]);
    setIsSimPanelOpen(true);
    onNotify?.(
      `Berhasil menyusun ${generated.length} rekomendasi penyatuan SKU terpencar (${totalPcs} pcs) dari ${fromRacks} rak ke ${toRacks} rak terdekat!`,
      'success'
    );
  };

  const handleGenerateAbcdToKoliEvacuation = () => {
    const generated = generateConsolidatedAbcdToKoliMoves(
      allSlots,
      catalogMap,
      simulationMoves,
      evacRule
    );
    if (generated.length === 0) {
      onNotify?.(
        `Tidak ada SKU di Rak A–E yang memenuhi syarat (Stok ≥ ${evacRule.minStockThreshold} pcs), atau seluruhnya sudah masuk daftar rekomendasi.`,
        'info'
      );
      return;
    }
    const fromRacks = new Set(generated.map((m) => m.fromLokasi)).size;
    const toRacks = new Set(generated.map((m) => m.toLokasi)).size;
    const totalPcs = generated.reduce((acc, m) => acc + m.qty, 0);
    setSimulationMoves((prev) => [...prev, ...generated]);
    setIsSimPanelOpen(true);
    onNotify?.(
      `Berhasil menyusun rekomendasi evakuasi ${generated.length} SKU (${totalPcs} pcs) ke Koli! Buffer picking disisakan min ${evacRule.mandatoryPickingBuffer} pcs di rak A–E agar picker tidak kesulitan.`,
      'success'
    );
  };

  const buildWhatsAppTaskText = () => {
    const lines: string[] = [
      `*FORM TUGAS PICKER — REKOMENDASI PINDAH & REFILL RAK*`,
      `No. Dokumen: *${sjDocumentNumber}*`,
      `Tanggal: ${new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })}`,
      `Ringkasan: *${recommendationSummary.uniqueSkus} SKU (${recommendationSummary.totalPcs} pcs)* | *${recommendationSummary.uniqueFromRacks} Rak Asal ➔ ${recommendationSummary.uniqueToRacks} Rak Tujuan*`,
      `----------------------------------------`,
    ];

    groupedRecommendationRoutes.forEach((route, rIdx) => {
      const isToKoli = /^[RVZ]\d+$/i.test(route.toLokasi);
      const isFromKoli = /^[RVZ]\d+$/i.test(route.fromLokasi);
      const directionLabel = isFromKoli
        ? ' [Refill Koli ➔ A–E]'
        : isToKoli
        ? ' [Evakuasi A–E ➔ Koli]'
        : ' [Relokasi Rak A–E]';

      lines.push(
        `\n*RUTE ${rIdx + 1}: RAK ASAL [${route.fromLokasi}] ➔ KE RAK TUJUAN [${route.toLokasi}]*${directionLabel} (${route.totalPcs} pcs)`
      );
      route.items.forEach((m, iIdx) => {
        const sizeLabel = m.size && m.size !== '-' ? m.size : 'ALL';
        const typeBadge =
          m.moveType === 'EVAKUASI_KOLI'
            ? ' _(Simpan ke Koli)_'
            : m.moveType === 'REFILL_KOLI'
            ? ' _(Refill ke A–E)_'
            : '';
        lines.push(
          `  ${iIdx + 1}. *${m.nama_produk}* | Size: *${sizeLabel}*${typeBadge}\n     SKU: \`${m.sku}\` — Ambil: *${m.qty} pcs*`
        );
      });
    });

    lines.push(
      `\n----------------------------------------`,
      `_SOP Picker: Scan #OUT pada Rak Asal saat mengambil barang, lalu Scan #IN pada Rak Tujuan saat menaruh barang._`
    );
    return lines.join('\n');
  };

  const handleCopySimulationTask = async () => {
    if (simulationMoves.length === 0) return;
    try {
      await navigator.clipboard.writeText(buildWhatsAppTaskText());
      setCopiedSimText(true);
      setTimeout(() => setCopiedSimText(false), 2000);
      onNotify?.(
        'Teks tugas WhatsApp (lengkap dengan Nama Produk, Size, SKU & Rute Rak) berhasil disalin!',
        'success'
      );
    } catch {
      onNotify?.('Gagal menyalin teks ke clipboard.', 'error');
    }
  };

  const handleTriggerA4Print = () => {
    if (simulationMoves.length === 0) return;
    const dateStr = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const operatorName = session?.name || session?.username || 'Admin Gudang';

    let rowsHtml = '';
    let globalNo = 1;
    for (const route of groupedRecommendationRoutes) {
      rowsHtml += `
        <tr style="background:#f1f5f9;font-weight:800;">
          <td colspan="8" style="padding:7px 10px;border:1px solid #334155;font-size:11px;letter-spacing:0.02em;">
            RUTE PEMINDAHAN: DARI RAK ASAL [ ${route.fromLokasi} ] &nbsp;&rarr;&nbsp; MENUJU RAK TUJUAN [ ${route.toLokasi} ]
            &nbsp;&nbsp;(Subtotal: ${route.items.length} SKU / ${route.totalPcs} pcs)
          </td>
        </tr>
      `;
      for (const m of route.items) {
        const sizeStr = m.size && m.size !== '-' ? m.size : 'ALL';
        const typeLabel =
          m.moveType === 'REFILL_KOLI'
            ? 'Refill Koli → A–E'
            : m.moveType === 'RELOKASI_OVERLOAD'
            ? 'Rapikan Overload'
            : m.moveType === 'EVAKUASI_KOLI'
            ? 'Evakuasi A–E → Koli'
            : 'Relokasi Rak';
        rowsHtml += `
          <tr>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-family:monospace;">${globalNo++}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-family:monospace;font-weight:800;font-size:12px;">${m.fromLokasi}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-family:monospace;font-weight:800;font-size:12px;">${m.toLokasi}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;font-weight:700;">${m.sku}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:600;">${m.nama_produk}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:700;">${sizeStr}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-family:monospace;font-weight:800;font-size:12px;">${m.qty} pcs</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-size:10px;">
              [ &nbsp; ] #OUT &nbsp;&nbsp; [ &nbsp; ] #IN
              <div style="font-size:9px;color:#64748b;margin-top:2px;">${typeLabel}</div>
            </td>
          </tr>
        `;
      }
    }

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${sjDocumentNumber} - Surat Jalan Tugas Relokasi & Refill Rak</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; }
    .title { font-size: 16px; font-weight: 900; margin: 0 0 4px 0; letter-spacing: 0.02em; }
    .subtitle { font-size: 11px; color: #475569; margin: 0; }
    .meta-box { text-align: right; font-size: 11px; line-height: 1.5; }
    .summary-strip { display: flex; gap: 12px; margin-bottom: 12px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 12px; border-radius: 6px; }
    .summary-item { flex: 1; }
    .summary-label { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .summary-val { font-size: 13px; font-weight: 900; font-family: monospace; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th { background: #0f172a; color: #ffffff; font-size: 10px; text-transform: uppercase; padding: 7px 8px; border: 1px solid #0f172a; }
    .sop-note { font-size: 10px; background: #fffbeb; border: 1px solid #fcd34d; padding: 8px 10px; border-radius: 6px; margin-bottom: 20px; }
    .signatures { display: flex; justify-content: space-between; margin-top: 28px; page-break-inside: avoid; }
    .sig-col { width: 30%; text-align: center; }
    .sig-line { margin-top: 52px; border-top: 1px solid #334155; padding-top: 4px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">SURAT JALAN / FORM TUGAS PICKER (REFILL &amp; RELOKASI RAK)</div>
      <div class="subtitle">Warehouse Management System — Konsolidasi Putaway Rak Koli (R/V/Z) &amp; Rak Utama (A–E)</div>
    </div>
    <div class="meta-box">
      <div><strong>No. Dokumen:</strong> ${sjDocumentNumber}</div>
      <div><strong>Tanggal Cetak:</strong> ${dateStr}</div>
      <div><strong>Dibuat Oleh:</strong> ${operatorName}</div>
    </div>
  </div>

  <div class="summary-strip">
    <div class="summary-item">
      <div class="summary-label">Total Baris Tugas</div>
      <div class="summary-val">${recommendationSummary.totalMoves} Baris (${recommendationSummary.uniqueSkus} SKU)</div>
    </div>
    <div class="summary-item">
      <div class="summary-label">Total Kuantitas Fisik</div>
      <div class="summary-val">${recommendationSummary.totalPcs} Pcs</div>
    </div>
    <div class="summary-item">
      <div class="summary-label">Konsolidasi Titik Rak</div>
      <div class="summary-val">${recommendationSummary.uniqueFromRacks} Rak Asal &rarr; ${recommendationSummary.uniqueToRacks} Rak Tujuan</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:32px;">No</th>
        <th style="width:68px;">Rak Asal</th>
        <th style="width:68px;">Rak Tujuan</th>
        <th style="width:115px;">Kode SKU</th>
        <th>Nama Produk</th>
        <th style="width:48px;">Size</th>
        <th style="width:64px;">Qty Pindah</th>
        <th style="width:120px;">Ceklis Scan Fisik</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="sop-note">
    <strong>Instruksi Wajib Picker / Operator Gudang:</strong>
    1. Ambil barang sesuai <strong>Rak Asal</strong>, pastikan <strong>SKU, Nama Produk, Size, dan Qty</strong> sesuai fisik, lalu lakukan scan <strong>#OUT</strong> pada Rak Asal.<br/>
    2. Tempatkan barang secara rapi ke <strong>Rak Tujuan</strong> yang telah dikonsolidasi (jangan dipecah ke rak lain tanpa scan), lalu lakukan scan <strong>#IN</strong> pada Rak Tujuan.
  </div>

  <div class="signatures">
    <div class="sig-col">
      <div>Ditugaskan Oleh (Admin / Leader)</div>
      <div class="sig-line">${operatorName}</div>
    </div>
    <div class="sig-col">
      <div>Dikerjakan Oleh (Picker Gudang)</div>
      <div class="sig-line">( ........................................ )</div>
    </div>
    <div class="sig-col">
      <div>Diverifikasi Oleh (Supervisor / QC)</div>
      <div class="sig-line">( ........................................ )</div>
    </div>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(htmlContent);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
        }, 2000);
      }, 250);
    }
  };

  return (
    <div className="space-y-3 md:space-y-4 w-full max-w-full min-w-0 overflow-x-hidden pb-6">
      {/* ============================================================================
          1 & 2 (DESKTOP >= md): EXECUTIVE CAPACITY SUMMARY & ZONE BREAKDOWN
          ============================================================================ */}
      <div className="hidden md:block space-y-4">
      <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-3.5 shadow-2xs min-w-0">
        {/* Top Header: Active Scope Summary + Primary/Secondary Actions (Anti-Collision Flex-Wrap) */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="flex items-center gap-3 min-w-[260px] flex-1">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/10 dark:bg-indigo-500/20 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight whitespace-nowrap">
                  {summaryStats.kpiTitle}
                </h2>
                {(() => {
                  const selUp = (selectedArea || '').trim().toUpperCase();
                  const isHeroUnlimited =
                    selUp === 'ON_PROGRESS' ||
                    selUp === 'ONPROGRESS' ||
                    Boolean(summaryStats.areas.find((a) => a.name.toUpperCase() === selUp)?.isUnlimited);
                  return (
                    <>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-mono font-black tabular-nums whitespace-nowrap">
                        {isHeroUnlimited ? '∞ Tanpa Batas' : `${summaryStats.overallPercent}%`}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {isHeroUnlimited
                          ? `${summaryStats.totalFilled.toLocaleString('id-ID')} pcs · ${summaryStats.totalRacks.toLocaleString('id-ID')} lokasi aktif`
                          : `${summaryStats.totalFilled.toLocaleString('id-ID')} / ${summaryStats.totalCapacity.toLocaleString('id-ID')} pcs`}
                      </span>
                    </>
                  );
                })()}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate min-w-0">
                  {summaryStats.kpiSubtitle}
                </p>
                {onRefreshStock && (isRefreshingStock || (lastSyncedAt && lastSyncedAt > 0)) && (
                  <span
                    className={`inline-flex items-center gap-1 text-[10.5px] font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      isRefreshingStock
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                    title="Data rak otomatis diperbarui saat ada perubahan stok atau pindah lokasi"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isRefreshingStock ? 'bg-indigo-500 animate-pulse' : 'bg-emerald-500'
                      }`}
                    />
                    {isRefreshingStock
                      ? 'Menyinkronkan...'
                      : `Auto-sync ${new Date(lastSyncedAt!).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Toolbar Actions: 1 tombol solid primary + Sinkron + toggle Pusat Alat Kapasitas */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setInterWhModalDirection('REPLENISH_TO_MAIN')}
              className="h-9 px-3.5 text-xs font-extrabold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
              title={`Rekomendasi Replenish & Tarik stok antara ${interWhPair.mainShortName} dan ${interWhPair.supportShortName}`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Replenish &amp; Tarik</span>
              {(interWhQuickCounts.replenishSkus > 0 || interWhQuickCounts.replenishWh2Skus > 0 || interWhQuickCounts.pullSkus > 0) && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-white text-[10px] font-mono font-bold tabular-nums">
                  {interWhQuickCounts.replenishSkus + interWhQuickCounts.replenishWh2Skus + interWhQuickCounts.pullSkus}
                </span>
              )}
            </button>

            {onRefreshStock && (
              <button
                type="button"
                onClick={onRefreshStock}
                disabled={isRefreshingStock}
                className="h-9 px-3 text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                title="Sinkronkan data stok fisik terbaru dari database"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-500 shrink-0 ${isRefreshingStock ? 'animate-spin' : ''}`} />
                <span>Sinkron</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleToolsHubExpanded}
              className={`h-9 px-3 text-xs font-bold rounded-xl border transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                isToolsHubExpanded
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border-slate-300 dark:border-slate-700'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
              }`}
              title="Tampilkan atau ringkas semua alat kapasitas rak"
              aria-expanded={isToolsHubExpanded}
            >
              {isToolsHubExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Alat Kapasitas</span>
            </button>
          </div>
        </div>

        {/* Unified Capacity Tools Hub (3 workflow groups — all tools collected in 1 scannable place) */}
        {isToolsHubExpanded && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 min-w-0">
            {/* Group 1: Transfer WH 1 <-> WH 2 */}
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-[#0E1420] border border-slate-200/80 dark:border-slate-800 space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Transfer {interWhPair.mainShortName} ↔ {interWhPair.supportShortName}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setInterWhModalDirection('REPLENISH_TO_MAIN')}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-slate-800/90 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title={`Isi stok kurang/kosong di ${interWhPair.mainShortName} dari stok melimpah ${interWhPair.supportShortName}`}
                >
                  <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Replenish {interWhPair.mainShortName}</span>
                  {interWhQuickCounts.replenishSkus > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-bold tabular-nums">
                      {interWhQuickCounts.replenishSkus}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setInterWhModalDirection('REPLENISH_KOLI_TO_WH2')}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-slate-800/90 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title={`Isi stok kurang/kosong di rak utama ${interWhPair.supportShortName} (F–J) dari Koli aktif (R/V/Z/X/K+Rak)`}
                >
                  <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Koli → {interWhPair.supportShortName}</span>
                  {interWhQuickCounts.replenishWh2Skus > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-bold tabular-nums">
                      {interWhQuickCounts.replenishWh2Skus}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setInterWhModalDirection('PULL_FROM_MAIN')}
                  className="px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-900/70 bg-white dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title={`Tarik stok berlebih dari ${interWhPair.mainShortName} ke ${interWhPair.supportShortName}`}
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Tarik ke {interWhPair.supportShortName}</span>
                  {interWhQuickCounts.pullSkus > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[10px] font-mono font-bold tabular-nums">
                      {interWhQuickCounts.pullSkus}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setInterWhModalDirection('PULL_WH2_TO_KOLI')}
                  className="px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-900/70 bg-white dark:bg-slate-800/90 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title={`Tarik stok berlebih (atau rak non-aktif) dari ${interWhPair.supportShortName} ke Koli aktif`}
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{interWhPair.supportShortName} → Koli</span>
                  {interWhQuickCounts.pullWh2KoliSkus > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[10px] font-mono font-bold tabular-nums">
                      {interWhQuickCounts.pullWh2KoliSkus}
                    </span>
                  )}
                </button>
                {canMultiSelectRacks && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMultiSelectMode(true);
                      handleSelectEmptyFiltered();
                      if (filteredEmptyTargetSlots.length === 0) {
                        onNotify?.('Tidak ada rak kosong pada filter saat ini. Pilih rak longgar secara manual.', 'info');
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    title="Pilih rak kosong untuk diisi langsung dari Koli"
                  >
                    <Boxes className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Isi Rak Kosong</span>
                  </button>
                )}
              </div>
            </div>

            {/* Group 2: Operasi & Penataan Rak */}
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-[#0E1420] border border-slate-200/80 dark:border-slate-800 space-y-1.5 min-w-0">
              <div className="px-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Operasi &amp; Penataan Rak
              </div>
              <div className="flex flex-wrap gap-1.5">
                {canRelocateRack && (
                  <button
                    type="button"
                    onClick={() => {
                      setRelocationInitialFromLocations([]);
                      setRelocationInitialFromLoc('');
                      setIsRelocationModalOpen(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    title="Pindahkan isi stok dari satu rak ke rak lain secara langsung (#OUT + #IN)"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Relokasi Rak</span>
                  </button>
                )}
                {canUsePutaway && (
                  <button
                    type="button"
                    onClick={() => setIsPutawayPanelOpen((prev) => !prev)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isPutawayPanelOpen || activePutawayTasks.length > 0 || putawayOutboxCount > 0
                        ? 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-300 dark:border-cyan-700'
                        : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                    title="Kelola antrean Tugas Putaway aktif maupun riwayat"
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    <span>Tugas Putaway</span>
                    {activePutawayTasks.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-cyan-600 text-white text-[10px] font-mono font-bold tabular-nums">
                        {activePutawayTasks.length}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsSimPanelOpen((prev) => !prev)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isSimPanelOpen || simulationMoves.length > 0
                      ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-700'
                      : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                  title="Rapikan Overload, Satukan SKU Terpencar, Evakuasi & Pindah Manual"
                >
                  <Sparkles className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                  <span>Saran Penataan</span>
                  {simulationMoves.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-purple-600 text-white text-[10px] font-mono font-bold tabular-nums">
                      {simulationMoves.length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Group 3: Audit, Visual & Pengaturan */}
            <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-[#0E1420] border border-slate-200/80 dark:border-slate-800 space-y-1.5 min-w-0">
              <div className="px-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Audit, Denah &amp; Pengaturan
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('wms_open_stock_take_recommendations'))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Rekomendasi Stock Take Ulang untuk lokasi anomali, minus, dan terkait"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Stock Take Ulang</span>
                </button>
                {onOpenFloorplan2D && (
                  <button
                    type="button"
                    onClick={onOpenFloorplan2D}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    title="Buka Denah Blueprint 2D & Editor 3D"
                  >
                    <MapIcon className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>Denah 2D &amp; 3D</span>
                  </button>
                )}
                {canManageCapacityConfig && (
                  <button
                    type="button"
                    onClick={() => handleOpenSetupModal()}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    title="Pengaturan gedung, zona, kapasitas, susunan rak & buffer"
                  >
                    <Sliders className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Setup Kapasitas</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Multi-Gudang / Multi-Ruko Building Filter Strip (Neutral Dark Active Pill — Single Primary Hierarchy) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => {
              setSelectedBuildingId('ALL');
              setSelectedZoneId('ALL');
              setSelectedArea('ALL');
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              selectedBuildingId === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 shadow-2xs'
                : 'bg-slate-50 dark:bg-[#0E1420] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>Semua Gedung ({totalRukoCount} Ruko)</span>
          </button>
          {buildings.map((b) => {
            const isAct = selectedBuildingId === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelectedBuildingId(isAct ? 'ALL' : b.id);
                  setSelectedZoneId('ALL');
                  setSelectedArea('ALL');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  isAct
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 shadow-2xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                }`}
              >
                <span>{b.shortName}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                    isAct
                      ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-500'
                  }`}
                >
                  {b.rukoCount} ruko
                </span>
              </button>
            );
          })}
        </div>

        {/* Dynamic Storage Area Segment Strip: 100% mengikuti Area pada Setup; sembunyikan bila gedung hanya memiliki <= 1 Area agar tidak duplikat dengan KPI Header */}
        {summaryStats.areas.length > 1 && (() => {
          const dynamicSegments = [
            {
              key: 'ALL',
              active: selectedArea === 'ALL',
              title: activeBuildingMeta ? `Semua di ${activeBuildingMeta.shortName}` : 'Semua Gedung',
              subtitle: `${summaryStats.warehouseTotal.totalRacks} lokasi terdaftar`,
              percent: summaryStats.warehouseTotal.overallPercent,
              filled: summaryStats.warehouseTotal.totalFilled,
              cap: summaryStats.warehouseTotal.totalCapacity,
              overload: summaryStats.warehouseTotal.overloadCount,
              isUnlimited: false,
              barColor: 'bg-indigo-600',
            },
            ...summaryStats.areas.map((a) => ({
              key: a.name,
              active: selectedArea.trim().toUpperCase() === a.name.toUpperCase(),
              title: a.name,
              subtitle: a.prefixSummary,
              percent: a.overallPercent,
              filled: a.totalFilled,
              cap: a.totalCapacity,
              overload: a.overloadCount,
              isUnlimited: a.isUnlimited,
              barColor: a.barColor,
            })),
          ];

          const gridColsClass =
            dynamicSegments.length <= 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : dynamicSegments.length === 3
                ? 'grid-cols-1 sm:grid-cols-3'
                : dynamicSegments.length === 4
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                  : dynamicSegments.length === 5
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6';

          return (
            <div className={`grid ${gridColsClass} gap-2.5 min-w-0`}>
              {dynamicSegments.map((seg) => (
            <button
              key={seg.key}
              type="button"
              onClick={() => {
                if (seg.key === 'ALL') {
                  setSelectedArea('ALL');
                } else {
                  setSelectedArea((prev) => (seg.active ? 'ALL' : seg.key));
                }
                setSelectedZoneId('ALL');
              }}
              className={`min-w-0 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                seg.active
                  ? 'bg-indigo-50/70 dark:bg-indigo-950/35 border-indigo-500 ring-1 ring-indigo-500/30'
                  : 'bg-slate-50/70 dark:bg-[#0E1420] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {seg.title}
                </span>
                <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
                  {seg.isUnlimited ? '∞' : `${seg.percent}%`}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full bg-slate-200/70 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-transform duration-200 origin-left ${
                    seg.percent > 100 ? 'bg-rose-600' : seg.barColor
                  }`}
                  style={{
                    transform: `scaleX(${seg.isUnlimited ? (seg.filled > 0 ? 1 : 0) : Math.min(1, seg.percent / 100)})`,
                  }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                <span className="truncate">
                  {seg.isUnlimited
                    ? `${seg.filled.toLocaleString('id-ID')} pcs · Tanpa Batas`
                    : `${seg.filled.toLocaleString('id-ID')} / ${seg.cap.toLocaleString('id-ID')} pcs`}
                </span>
                {seg.overload > 0 ? (
                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">
                    {seg.overload} overload
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 truncate font-sans">{seg.subtitle}</span>
                )}
              </div>
            </button>
              ))}
            </div>
          );
        })()}

        {/* Compact Status Quick-Filter Bar */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            {(
              [
                {
                  id: 'ALL' as StatusFilter,
                  label: 'Semua Lokasi',
                  count: summaryStats.totalRacks,
                  dot: 'bg-indigo-500',
                  activeCls: 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600',
                },
                {
                  id: 'OVERLOAD' as StatusFilter,
                  label: 'Overload (>100%)',
                  count: summaryStats.overloadCount,
                  dot: 'bg-rose-500',
                  activeCls: 'bg-rose-600 text-white border-rose-600',
                },
                {
                  id: 'WARNING_FULL' as StatusFilter,
                  label: 'Hampir Penuh (75–100%)',
                  count: summaryStats.warningFullCount,
                  dot: 'bg-amber-500',
                  activeCls: 'bg-amber-500 text-white border-amber-500',
                },
                {
                  id: 'SAFE' as StatusFilter,
                  label: 'Tersedia (1–74%)',
                  count: summaryStats.safeCount,
                  dot: 'bg-emerald-500',
                  activeCls: 'bg-emerald-600 text-white border-emerald-600',
                },
                {
                  id: 'EMPTY' as StatusFilter,
                  label: 'Kosong (0%)',
                  count: summaryStats.emptyCount,
                  dot: 'bg-slate-400',
                  activeCls: 'bg-slate-700 text-white border-slate-700',
                },
              ]
            ).map((st) => {
              const isActive = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    setStatusFilter((prev) => (prev === st.id && st.id !== 'ALL' ? 'ALL' : st.id))
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? st.activeCls
                      : 'bg-white dark:bg-[#0E1420] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {!isActive && <span className={`w-2 h-2 rounded-full ${st.dot} shrink-0`} />}
                  <span>{st.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] px-1.5 py-0.2 rounded ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st.count.toLocaleString('id-ID')}
                  </span>
                </button>
              );
            })}
          </div>

          {(selectedArea !== 'ALL' || selectedZoneId !== 'ALL' || statusFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSelectedArea('ALL');
                setSelectedZoneId('ALL');
                setStatusFilter('ALL');
              }}
              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer flex items-center gap-1 shrink-0 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>
      </div>

      {/* ============================================================================
          2. COLLAPSIBLE ZONE BREAKDOWN CARDS (Sembunyikan bila seluruh zona hanya 1 rak tunggal agar tidak duplikat dengan Grid)
          ============================================================================ */}
      {summaryStats.zones.length > 0 && summaryStats.zones.some((z) => z.rackCount > 1) && (
      <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-3.5 space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsZonesExpanded((prev) => !prev)}
            className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
          >
            <span className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 group-hover:text-indigo-600">
              {isZonesExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  Ringkasan Zona Rak ({summaryStats.zones.length} Zona)
                </h3>
                {selectedZoneId !== 'ALL' && (
                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                    Filter Zona Aktif
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                Pilih zona penyimpanan untuk menyaring daftar rak
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {selectedZoneId !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedZoneId('ALL')}
                className="px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap"
              >
                Semua Zona
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsZonesExpanded((prev) => !prev)}
              className="px-2.5 py-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer whitespace-nowrap"
            >
              {isZonesExpanded ? 'Sembunyikan' : 'Tampilkan'}
            </button>
          </div>
        </div>

        {isZonesExpanded && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-6 min-[2000px]:grid-cols-7 gap-2">
            {summaryStats.zones.map((z) => {
              const isUnlimitedZone = z.area.toUpperCase() === 'ONPROGRESS' || z.defaultMaxCapacity <= 0;
              const pct = isUnlimitedZone ? 0 : z.maxCapacity > 0 ? Math.round((z.currentQty / z.maxCapacity) * 100) : 0;
              const style = COLOR_STYLES[z.color] || COLOR_STYLES.slate;
              const isSelected = selectedZoneId === z.zoneId;
              return (
                <button
                  key={z.zoneId}
                  type="button"
                  onClick={() => {
                    const nextZone = selectedZoneId === z.zoneId ? 'ALL' : z.zoneId;
                    setSelectedZoneId(nextZone);
                    if (nextZone !== 'ALL') {
                      setSelectedArea('ALL');
                    }
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'ring-1 ring-indigo-500 border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                      : 'bg-slate-50/60 dark:bg-[#0E1420] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${style.bar} shrink-0`} />
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {z.zoneName}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        <span>{z.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {isUnlimitedZone ? 'Tanpa Batas' : `Max ${z.defaultMaxCapacity}/rak`}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-black font-mono tabular-nums shrink-0 ${
                        pct > 100 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {isUnlimitedZone ? '∞' : `${pct}%`}
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-transform duration-200 origin-left ${
                        pct > 100 ? 'bg-rose-600' : style.bar
                      }`}
                      style={{
                        transform: `scaleX(${isUnlimitedZone ? (z.currentQty > 0 ? 1 : 0) : Math.min(1, pct / 100)})`,
                      }}
                    />
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>
                      {isUnlimitedZone
                        ? `${z.currentQty.toLocaleString('id-ID')} pcs`
                        : `${z.currentQty.toLocaleString('id-ID')}/${z.maxCapacity.toLocaleString('id-ID')}`}
                    </span>
                    <span>
                      {z.activeRackCount}/{z.rackCount} {isUnlimitedZone ? 'lok' : 'rak'}
                      {z.overloadRackCount > 0 ? (
                        <strong className="text-rose-600 dark:text-rose-400 ml-1">
                          · {z.overloadRackCount}!
                        </strong>
                      ) : null}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      )}
      </div>

      {/* ============================================================================
          3. REKOMENDASI PINDAH & REFILL RAK (Koli -> ABCD & Relokasi Overload)
          ============================================================================ */}
      {(isSimPanelOpen || simulationMoves.length > 0) && (
        <div className="bg-purple-50/70 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/60 rounded-2xl p-4 space-y-3.5">
          {/* Top Header Row: Title & Full-Width Description */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-purple-200/60 dark:border-purple-800/50 min-w-0">
            <div className="flex items-start gap-3 min-w-[240px] flex-1">
              <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
                <ArrowRightLeft className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-black text-purple-950 dark:text-purple-100">
                    Rekomendasi Pindah &amp; Refill Rak
                  </h4>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-purple-200/80 dark:bg-purple-900/70 text-purple-900 dark:text-purple-200">
                    Tugas Picker — WA &amp; SJ A4
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Kelola suplai stok dari <strong>Rak Koli (R, V, Z) ke Rak Utama (A–E)</strong>, penataan rak melebihi kapasitas, serta konsolidasi lokasi SKU.
                </p>
              </div>
            </div>

            {/* Secondary / Export Actions (Shown on Right, wraps cleanly without squishing title) */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {canRelocateRack && (
                <button
                  type="button"
                  onClick={() => {
                    setRelocationInitialFromLocations([]);
                    setRelocationInitialFromLoc('');
                    setIsRelocationModalOpen(true);
                  }}
                  className="px-3 py-2 text-xs font-extrabold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs transition-colors"
                  title="Eksekusi pindah rak langsung ke log mutasi (#OUT & #IN)"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>Relokasi Rak Langsung</span>
                </button>
              )}
              {simulationMoves.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={isCreatingSimPickingTask}
                    onClick={async () => {
                      setIsCreatingSimPickingTask(true);
                      try {
                        const result = await createInterWarehousePickingTaskAndMeta({
                          direction: 'RELOCATION',
                          fromBuildingName: interWhPair.mainShortName,
                          toBuildingName: 'Rak Tujuan',
                          createdBy: currentOperatorName,
                          items: simulationMoves.map((m) => ({
                            sku: m.sku,
                            nama_produk: m.nama_produk,
                            size: m.size || '-',
                            fromLokasi: m.fromLokasi,
                            toLokasi: m.toLokasi,
                            qty: m.qty,
                          })),
                        });
                        onNotify?.(
                          `Tugas Picking ${result.noSj} berhasil dibuat & SJ A4 QR siap dicetak.`,
                          'success'
                        );
                        await printTransferPickingSuratJalanA4(result.metaRecord);
                      } catch (err: any) {
                        onNotify?.(err?.message || 'Gagal membuat Tugas Picking.', 'error');
                      } finally {
                        setIsCreatingSimPickingTask(false);
                      }
                    }}
                    className="px-3 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs transition-colors"
                    title="Buat Tugas Picking di aplikasi (RLK) & cetak Surat Jalan A4 ber-QR #OUT"
                  >
                    {isCreatingSimPickingTask ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ClipboardList className="w-3.5 h-3.5" />
                    )}
                    <span>Buat Tugas Picking &amp; A4</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopySimulationTask}
                    className="px-3 py-2 text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs transition-colors"
                  >
                    {copiedSimText ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedSimText ? 'Teks WA Tersalin!' : 'Salin Tugas WA'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSjPrintModalOpen(true)}
                    className="px-3 py-2 text-xs font-extrabold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak SJ Tugas Picker (A4)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSimulationMoves([])}
                    className="px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 text-rose-600 border border-rose-200 dark:border-rose-900 rounded-xl hover:bg-rose-50 cursor-pointer flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setIsSimPanelOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl hover:bg-purple-100/70 dark:hover:bg-purple-900/40 cursor-pointer"
                title="Tutup panel rekomendasi"
                aria-label="Tutup panel rekomendasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Generator Action Cards Row: 1. Auto-Refill Koli -> ABCD, 2. Rapikan Overload, 3. Satukan SKU Terpencar, 4. Evakuasi ABCD -> Koli */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-6 min-[2000px]:grid-cols-8 gap-2.5">
            {/* 1. Refill Koli -> ABCD */}
            <div className="flex flex-col justify-between gap-2 p-3 rounded-xl bg-white dark:bg-[#131d31] border border-emerald-200 dark:border-emerald-900/60">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Boxes className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">Suplai Koli ➔ Rak A–E</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Refill stok menipis (&le; {config.refillTriggerThreshold ?? 3} pcs) dari Koli
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {koliRefillSummary.totalRefillableSkus > 0 ? (
                    <span>
                      {koliRefillSummary.totalRefillableSkus} SKU ({koliRefillSummary.totalRefillablePcs} pcs)
                    </span>
                  ) : (
                    <span>Semua SKU cukup</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateKoliRefill}
                  disabled={koliRefillSummary.totalRefillableSkus === 0}
                  className="px-3 py-1.5 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shrink-0 transition-colors"
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>
                    Refill
                    {koliRefillSummary.totalRefillableSkus > 0
                      ? ` (${koliRefillSummary.totalRefillableSkus})`
                      : ''}
                  </span>
                </button>
              </div>
            </div>

            {/* 2. Rapikan Overload */}
            <div className="flex flex-col justify-between gap-2 p-3 rounded-xl bg-white dark:bg-[#131d31] border border-amber-200 dark:border-amber-900/60">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">Rapikan Overload (&gt;100%)</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Alokasikan ke rak aman (maks {config.safeOccupancyCapPercent ?? 75}%)
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {summaryStats.overloadCount > 0 ? (
                    <span className="text-rose-600 font-bold">
                      {summaryStats.overloadCount} Rak Overload
                    </span>
                  ) : (
                    <span>Kapasitas aman</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateOverloadRelocation}
                  disabled={summaryStats.overloadCount === 0}
                  className="px-3 py-1.5 text-xs font-extrabold bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-black rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shrink-0 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Rapikan ({summaryStats.overloadCount})</span>
                </button>
              </div>
            </div>

            {/* 3. Satukan SKU Terpencar */}
            <div className="flex flex-col justify-between gap-2 p-3 rounded-xl bg-white dark:bg-[#131d31] border border-purple-200 dark:border-purple-900/60">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                  <span className="truncate">Satukan SKU Terpencar</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Satukan barang terpisah (&gt; {config.consolidationDistanceThreshold ?? 3} rak)
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {scatteredSkuSummary.totalScatteredSkus > 0 ? (
                    <span>
                      {scatteredSkuSummary.totalScatteredSkus} SKU ({scatteredSkuSummary.totalMoveablePcs} pcs)
                    </span>
                  ) : (
                    <span>Stok terkonsolidasi</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateSkuConsolidation}
                  disabled={scatteredSkuSummary.totalScatteredSkus === 0}
                  className="px-3 py-1.5 text-xs font-extrabold bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shrink-0 transition-colors"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    Satukan
                    {scatteredSkuSummary.totalScatteredSkus > 0
                      ? ` (${scatteredSkuSummary.totalScatteredSkus})`
                      : ''}
                  </span>
                </button>
              </div>
            </div>

            {/* 4. Evakuasi ABCD -> Koli */}
            <div className="flex flex-col justify-between gap-2 p-3 rounded-xl bg-white dark:bg-[#131d31] border border-blue-200 dark:border-blue-900/60">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Archive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="truncate">Evakuasi ke Koli</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    Simpan buffer (sisakan {evacRule.mandatoryPickingBuffer} pcs)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEvacConfig((v) => !v)}
                  className={`p-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                    showEvacConfig
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                  }`}
                  title="Atur Syarat: Minimal Stok, Sisa Buffer Picking & % Pindah"
                >
                  <Sliders className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {abcdToKoliSummary.candidateSkusCount > 0 ? (
                    <span>
                      {abcdToKoliSummary.candidateSkusCount} SKU ({abcdToKoliSummary.totalExcessPcs} pcs)
                    </span>
                  ) : (
                    <span>Stok picking aman</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateAbcdToKoliEvacuation}
                  disabled={abcdToKoliSummary.candidateSkusCount === 0 && summaryStats.overloadCount === 0}
                  className="px-3 py-1.5 text-xs font-extrabold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs shrink-0 transition-colors"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>
                    Simpan
                    {abcdToKoliSummary.candidateSkusCount > 0
                      ? ` (${abcdToKoliSummary.candidateSkusCount})`
                      : ''}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible Parameter Configuration Panel for Evakuasi ke Koli */}
          {showEvacConfig && (
            <div className="p-4 rounded-xl bg-white dark:bg-[#131d31] border border-blue-300 dark:border-blue-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-black text-slate-900 dark:text-white">
                    Pengaturan Syarat Evakuasi A–E ➔ Koli (Perlindungan Buffer Picker)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEvacConfig(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Pastikan stok minimum tetap tersedia di rak utama (A–E) untuk kebutuhan pengambilan pesanan harian sebelum memindahkan kelebihan stok ke area Kolian.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                {/* 1. Min Stock Threshold */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    1. Minimal Stok di Rak A–E
                  </label>
                  <div className="flex items-center gap-2">
                    <NumberInput
                      min={5}
                      max={150}
                      step={5}
                      emptyFallback={25}
                      value={evacRule.minStockThreshold}
                      selectOnFocus
                      onValueChange={(val) =>
                        setEvacRule((prev) => ({
                          ...prev,
                          minStockThreshold: Math.max(5, val),
                        }))
                      }
                      className="w-20 px-2 py-1 text-xs font-bold font-mono bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500 font-bold">pcs</span>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Hanya SKU dengan stok &ge; {evacRule.minStockThreshold} pcs yang dievaluasi. SKU dengan stok sedikit diabaikan.
                  </p>
                </div>

                {/* 2. Mandatory Picking Buffer */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    2. Sisa Wajib Tinggal di Rak A–E
                  </label>
                  <div className="flex items-center gap-2">
                    <NumberInput
                      min={1}
                      max={40}
                      step={1}
                      emptyFallback={10}
                      value={evacRule.mandatoryPickingBuffer}
                      selectOnFocus
                      onValueChange={(val) =>
                        setEvacRule((prev) => ({
                          ...prev,
                          mandatoryPickingBuffer: Math.max(1, val),
                        }))
                      }
                      className="w-20 px-2 py-1 text-xs font-bold font-mono bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500 font-bold">pcs</span>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Stok minimal yang <strong>WAJIB tertinggal</strong> di rak A–E untuk kebutuhan pesanan picker harian.
                  </p>
                </div>

                {/* 3. Evacuate Percentage */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    3. Persentase Dipindah ke Koli
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[40, 50, 60, 70, 80].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() =>
                          setEvacRule((prev) => ({
                            ...prev,
                            evacuatePercent: pct,
                          }))
                        }
                        className={`px-2 py-1 text-xs font-bold rounded cursor-pointer transition-colors ${
                          evacRule.evacuatePercent === pct
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Dari kelebihan stok, pindahkan {evacRule.evacuatePercent}% ke Koli (R, V, Z).
                  </p>
                </div>
              </div>

              {/* Interactive Simulation Example & Save Button */}
              <div className="px-3 py-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-[11px] text-blue-900 dark:text-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="leading-relaxed">
                  💡 <strong>Simulasi Riil:</strong> Jika ada SKU berisi <strong>30 pcs</strong> di rak A001 ➔ sistem akan menyisakan <strong>{Math.max(evacRule.mandatoryPickingBuffer, Math.round(30 * (1 - evacRule.evacuatePercent / 100)))} pcs</strong> di rak A001 (untuk picking harian), dan merekomendasikan <strong>{30 - Math.max(evacRule.mandatoryPickingBuffer, Math.round(30 * (1 - evacRule.evacuatePercent / 100)))} pcs ({Math.round(((30 - Math.max(evacRule.mandatoryPickingBuffer, Math.round(30 * (1 - evacRule.evacuatePercent / 100)))) / 30) * 100)}%)</strong> dipindah ke Koli R/V/Z.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSavingConfig}
                    onClick={() => handleSaveEvacuationRule(evacRule)}
                    className="px-3 py-1.5 text-xs font-extrabold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan ke Database'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEvacRule(DEFAULT_ABCD_TO_KOLI_RULE)}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer"
                  >
                    Reset Standar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Manual Add Recommendation Form */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end bg-white dark:bg-[#131d31] p-3 rounded-xl border border-purple-200/70 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Dari Rak Asal (Koli / A–E)
              </label>
              <input
                type="text"
                value={simFromLoc}
                onChange={(e) => setSimFromLoc(e.target.value.toUpperCase())}
                placeholder="Contoh: R001 atau A001"
                className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Ke Rak Tujuan (A–E / X)
              </label>
              <input
                type="text"
                value={simToLoc}
                onChange={(e) => setSimToLoc(e.target.value.toUpperCase())}
                placeholder="Contoh: A004"
                className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div className="relative">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Kode SKU / Cari Produk
              </label>
              <input
                type="text"
                value={simSku}
                onFocus={() => setIsSimSkuOpen(true)}
                onBlur={() => setTimeout(() => setIsSimSkuOpen(false), 180)}
                onChange={(e) => {
                  setSimSku(e.target.value);
                  setIsSimSkuOpen(true);
                }}
                placeholder="Ketik SKU atau nama/size produk..."
                className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
              {isSimSkuOpen && simSku.trim().length >= 2 && (() => {
                const sourceSlot = simFromLoc ? allSlots.find((s) => s.lokasi.toUpperCase() === simFromLoc.trim().toUpperCase()) : null;
                const candidateItems = sourceSlot?.items?.length
                  ? sourceSlot.items.map((it) => ({ k: it.sku, p: it.nama_produk, s: it.size, lokasi: sourceSlot.lokasi }))
                  : (productCatalog || []);
                const hits = rankProductPartialMatches(
                  simSku,
                  candidateItems,
                  (p: any) => ({
                    sku: p.k || p.sku || '',
                    name: p.p || p.nama_produk || p.n || '',
                    size: p.s || p.size || '',
                    color: p.warna || p.color || '',
                    category: p.category || p.kategori || '',
                    location: p.lokasi || '',
                  }),
                  10
                );
                if (hits.length === 0) return null;
                if (hits.length === 1 && String((hits[0] as any).k || '').toUpperCase() === simSku.trim().toUpperCase()) return null;
                return (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-44 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {hits.map((p: any) => {
                      const pSku = String(p.k || p.sku || '').toUpperCase();
                      const pName = String(p.p || p.nama_produk || p.n || pSku);
                      const pSize = String(p.s || p.size || '');
                      return (
                        <button
                          key={pSku}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSimSku(pSku);
                            setIsSimSkuOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400 truncate">{pSku}</div>
                            <div className="text-[11px] text-slate-700 dark:text-slate-200 truncate">{pName}</div>
                          </div>
                          {pSize && pSize !== '-' && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                              {pSize}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Jumlah Pindah (Pcs)
              </label>
              <NumberInput
                min={1}
                value={simQty}
                selectOnFocus
                onValueChange={(val) => setSimQty(Math.max(1, val))}
                className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={handleAddSimulationMove}
              className="px-4 py-1.5 text-xs font-extrabold bg-purple-600 hover:bg-purple-500 text-white rounded-lg flex items-center justify-center gap-1.5 cursor-pointer h-[32px] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Tugas Pindah</span>
            </button>
          </div>

          {/* Consolidated Routes & Items Table */}
          {simulationMoves.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-purple-100/70 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-bold text-purple-950 dark:text-purple-200">
                  <FileText className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  <span>No. SJ Tugas:</span>
                  <span className="font-mono font-black">{sjDocumentNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Total: <strong>{recommendationSummary.uniqueSkus} SKU</strong> (
                    <strong>{recommendationSummary.totalPcs} pcs</strong>)
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Konsolidasi Rute: Dari{' '}
                    <strong>{recommendationSummary.uniqueFromRacks} Rak Asal</strong> ➔ Dipadatkan ke{' '}
                    <strong>{recommendationSummary.uniqueToRacks} Rak Tujuan</strong>
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Stok asli baru berubah saat Picker melakukan scan #OUT &amp; #IN
                </span>
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {groupedRecommendationRoutes.map((route, rIdx) => {
                  const fromSlot = slotByLokasi.get(route.fromLokasi);
                  const toSlot = slotByLokasi.get(route.toLokasi);
                  return (
                    <div
                      key={route.routeKey}
                      className="bg-white dark:bg-[#131d31] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      {/* Route Header */}
                      <div className="px-3.5 py-2 bg-slate-50 dark:bg-[#0E1420] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="font-sans font-extrabold text-slate-500">
                            RUTE #{rIdx + 1}:
                          </span>
                          <strong className="text-slate-900 dark:text-white text-sm">
                            {route.fromLokasi}
                          </strong>
                          {fromSlot && (
                            <span className="text-slate-400 text-[11px]">
                              ({fromSlot.fillPercent}% ➔ {fromSlot.simulatedPercent}%)
                            </span>
                          )}
                          <ArrowRight className="w-3.5 h-3.5 text-purple-500" />
                          <strong className="text-purple-600 dark:text-purple-400 text-sm">
                            {route.toLokasi}
                          </strong>
                          {toSlot && (
                            <span className="text-slate-400 text-[11px]">
                              ({toSlot.fillPercent}% ➔ {toSlot.simulatedPercent}% · Max{' '}
                              {toSlot.maxCapacity} pcs)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                          {route.items.length} SKU · Subtotal {route.totalPcs} pcs
                        </div>
                      </div>

                      {/* Items in this Route */}
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {route.items.map((m) => (
                          <div
                            key={m.id}
                            className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {m.nama_produk}
                                </span>
                                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 font-mono">
                                  Size: {m.size || 'ALL'}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500">
                                  ({m.sku})
                                </span>
                                {m.moveType === 'EVAKUASI_KOLI' && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300">
                                    Evakuasi A–E ➔ Koli
                                  </span>
                                )}
                                {m.moveType === 'REFILL_KOLI' && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                                    Refill Koli ➔ A–E
                                  </span>
                                )}
                                {m.moveType === 'RELOKASI_OVERLOAD' && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300">
                                    Rapikan Overload
                                  </span>
                                )}
                                {m.moveType === 'KONSOLIDASI_SKU' && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300">
                                    Satukan SKU Terpencar
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="font-mono tabular-nums font-black text-slate-900 dark:text-white">
                                {m.qty} pcs
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSimulationMoves((prev) => prev.filter((x) => x.id !== m.id))
                                }
                                className="text-rose-500 hover:text-rose-600 p-1 cursor-pointer"
                                title="Hapus baris rekomendasi ini"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================================
          3B. TUGAS PUTAWAY ACTIVE STRIP & COLLAPSIBLE PANEL
          ============================================================================ */}
      {canUsePutaway && !isPutawayPanelOpen && activePutawayTasks.length > 0 && (
        <div className="bg-white dark:bg-[#131d31] border border-cyan-200 dark:border-cyan-800/70 rounded-2xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-50 text-cyan-800 border border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800 text-[11px] font-extrabold shrink-0">
              <ClipboardList className="w-3.5 h-3.5" />
              <span>{activePutawayTasks.length} Tugas Putaway Aktif</span>
            </span>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {activePutawayTasks.map((t) => {
                const placed = (t.items || []).reduce((s, it) => s + (Number(it.qty_placed) || 0), 0);
                const target = (t.items || []).reduce((s, it) => s + (Number(it.qty_target) || 0), 0);
                const ops = (t.active_operators || [])
                  .map((o) => formatOperatorWithPersonName(o))
                  .join(', ');
                return (
                  <div
                    key={t.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {(t.source_locations || []).join(', ')}
                    </span>
                    <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-bold">
                      {placed}/{target} pcs
                    </span>
                    {ops && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                        ({ops})
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        saveActivePutawaySession({
                          taskId: t.id,
                          task: t,
                          activeTargetLoc: '',
                          rekapCatatan: t.catatan || '',
                          isMinimized: false,
                          timestamp: Date.now(),
                        });
                        setActivePutawayTask(t);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Buka / Bantu
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPutawayPanelOpen(true)}
            className="px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer shrink-0 self-start lg:self-auto"
          >
            Lihat Semua &amp; Riwayat
          </button>
        </div>
      )}

      {canUsePutaway && isPutawayPanelOpen && (
        <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <ClipboardList className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Manajemen Tugas Putaway (Transit X &amp; Kolian R/V/Z)
              </h3>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#0E1420] rounded-lg border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPutawayPanelTab('AKTIF')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                    putawayPanelTab === 'AKTIF'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Sedang Berjalan ({activePutawayTasks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPutawayPanelTab('RIWAYAT')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                    putawayPanelTab === 'RIWAYAT'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Riwayat ({historyPutawayTasks.length})
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPutawayCreateOpen(true)}
                className="px-3 py-1.5 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
                title="Buka form panggil untuk memilih rak Transit (X) atau Kolian (R/V/Z)"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Buat Tugas Putaway</span>
              </button>
              {putawayOutboxCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await syncAllPutawayOutboxBatches();
                    setPutawayOutboxCount(res.remainingBatches);
                    if (res.syncedBatches > 0) {
                      onNotify?.(`✅ ${res.syncedBatches} Tugas Putaway offline disinkronkan!`, 'success');
                      loadPutawayTasks(true);
                      if (onRelocationSuccess) onRelocationSuccess();
                      else onRefreshStock?.();
                    }
                  }}
                  className="px-2.5 py-1.5 text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300 rounded-xl cursor-pointer"
                >
                  Sync Antrean Offline ({putawayOutboxCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsPutawayPanelOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {(() => {
            const list = putawayPanelTab === 'AKTIF' ? activePutawayTasks : historyPutawayTasks;
            if (list.length === 0) {
              return (
                <div className="py-8 text-center space-y-2.5">
                  <div className="text-xs text-slate-400">
                    {putawayPanelTab === 'AKTIF'
                      ? 'Belum ada Tugas Putaway yang sedang berjalan. Klik tombol di bawah atau pilih rak Transit (X) / Kolian (R/V/Z) di denah.'
                      : 'Belum ada riwayat Tugas Putaway selesai atau dibatalkan.'}
                  </div>
                  {putawayPanelTab === 'AKTIF' && (
                    <button
                      type="button"
                      onClick={() => setIsPutawayCreateOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Panggil / Buat Tugas Putaway</span>
                    </button>
                  )}
                </div>
              );
            }
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {list.map((t) => {
                  const placed = (t.items || []).reduce((s, it) => s + (Number(it.qty_placed) || 0), 0);
                  const target = (t.items || []).reduce((s, it) => s + (Number(it.qty_target) || 0), 0);
                  const pct = target > 0 ? Math.min(100, Math.round((placed / target) * 100)) : 0;
                  return (
                    <div
                      key={t.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1420] flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-xs text-slate-900 dark:text-white truncate">
                            {t.invoice_putaway}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              t.status === 'AKTIF'
                                ? 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300'
                                : t.status === 'SELESAI'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {t.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {(t.source_locations || []).map((loc) => (
                            <span
                              key={loc}
                              className="px-1.5 py-0.2 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-[10px] text-slate-800 dark:text-slate-200"
                            >
                              {loc}
                            </span>
                          ))}
                          <span className="text-[10px] font-mono text-slate-500 ml-1">
                            Plafon {t.safe_cap_percent}%
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full origin-left bg-indigo-600 transition-transform"
                              style={{ transform: `scaleX(${pct / 100})` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-300">
                            {placed}/{target} pcs
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                          <Users className="w-3 h-3 shrink-0" />
                          <span>
                            {t.status === 'SELESAI' && t.completed_by
                              ? `Selesai oleh ${formatOperatorWithPersonName(t.completed_by)}`
                              : (t.active_operators || []).length > 0
                              ? t.active_operators.map((o) => formatOperatorWithPersonName(o)).join(', ')
                              : formatOperatorWithPersonName(t.created_by)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => printPutawayRouteA4(t)}
                            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                            title="Cetak A4"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => printPutawayRouteThermal(t, '80mm')}
                            className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                            title="Cetak Struk 80mm"
                          >
                            Struk
                          </button>
                        </div>

                        {t.status === 'AKTIF' && (
                          <div className="flex items-center gap-1.5">
                            {userIsSuperadmin && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await cancelPutawayTask(t.id, currentOperatorName, 'Force Cancel Admin');
                                  loadPutawayTasks(true);
                                  onNotify?.(`Tugas Putaway ${t.invoice_putaway} dibatalkan.`, 'info');
                                }}
                                className="px-2.5 py-1 text-[11px] font-bold bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-600 rounded-lg cursor-pointer"
                              >
                                Batal
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                saveActivePutawaySession({
                                  taskId: t.id,
                                  task: t,
                                  activeTargetLoc: '',
                                  rekapCatatan: t.catatan || '',
                                  isMinimized: false,
                                  timestamp: Date.now(),
                                });
                                setActivePutawayTask(t);
                              }}
                              className="px-3 py-1 text-[11px] font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg cursor-pointer"
                            >
                              Buka / Bantu
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* ============================================================================
          MOBILE-NATIVE APP VIEW (< md / Seluler)
          ============================================================================ */}
      <RackCapacityMobileView
        summaryStats={summaryStats}
        filteredSlots={filteredSlots}
        totalAllSlots={allSlots.length}
        selectedArea={selectedArea}
        onSelectArea={setSelectedArea}
        selectedZoneId={selectedZoneId}
        onSelectZoneId={(zoneId) => {
          setSelectedZoneId(zoneId);
          if (zoneId !== 'ALL') setSelectedArea('ALL');
        }}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        availableCategories={availableCategories}
        statusFilter={statusFilter}
        onSelectStatusFilter={setStatusFilter}
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        onResetAllFilters={() => {
          setSelectedArea('ALL');
          setSelectedZoneId('ALL');
          setSelectedCategory('ALL');
          setStatusFilter('ALL');
          setSearchQuery('');
        }}
        onSelectRack={(loc) => setSelectedRackLokasi(loc)}
        canRelocateRack={canRelocateRack}
        canUsePutaway={canUsePutaway}
        canManageCapacityConfig={canManageCapacityConfig}
        canMultiSelectRacks={canMultiSelectRacks}
        userIsSuperadmin={userIsSuperadmin}
        activePutawayCount={activePutawayTasks.length}
        putawayOutboxCount={putawayOutboxCount}
        simulationMovesCount={simulationMoves.length}
        isPutawayPanelOpen={isPutawayPanelOpen}
        isSimPanelOpen={isSimPanelOpen}
        onOpenRelocation={() => {
          setRelocationInitialFromLocations([]);
          setRelocationInitialFromLoc('');
          setIsRelocationModalOpen(true);
        }}
        onTogglePutawayPanel={() => {
          setIsPutawayPanelOpen((prev) => {
            const next = !prev;
            if (next) window.scrollTo({ top: 0, behavior: 'smooth' });
            return next;
          });
        }}
        onToggleSimPanel={() => {
          setIsSimPanelOpen((prev) => {
            const next = !prev;
            if (next) window.scrollTo({ top: 0, behavior: 'smooth' });
            return next;
          });
        }}
        onOpenSetupModal={handleOpenSetupModal}
        onOpenReplenishWh1={() => setInterWhModalDirection('REPLENISH_TO_MAIN')}
        onOpenReplenishWh2={() => setInterWhModalDirection('REPLENISH_KOLI_TO_WH2')}
        onOpenPullWh2={() => setInterWhModalDirection('PULL_FROM_MAIN')}
        onOpenStockTake={() => window.dispatchEvent(new CustomEvent('wms_open_stock_take_recommendations'))}
        interWhReplenishCount={interWhQuickCounts.replenishSkus}
        interWhReplenishWh2Count={interWhQuickCounts.replenishWh2Skus}
        interWhPullCount={interWhQuickCounts.pullSkus}
        mainBuildingLabel={interWhPair.mainShortName}
        supportBuildingLabel={interWhPair.supportShortName}
        onRefreshStock={onRefreshStock}
        isRefreshingStock={isRefreshingStock}
        lastSyncedAt={lastSyncedAt}
        isMultiSelectMode={isMultiSelectMode}
        selectedMultiLocs={selectedMultiLocs}
        selectedMultiStats={selectedMultiStats}
        filteredFilledCount={filteredFilledSlots.length}
        filteredEmptyCount={filteredEmptyTargetSlots.length}
        onToggleMultiSelectMode={() => {
          if (isMultiSelectMode) handleExitMultiSelectMode();
          else setIsMultiSelectMode(true);
        }}
        onToggleMultiRack={(loc) => handleToggleMultiRack(loc, false)}
        onSelectFilledFiltered={handleSelectFilledFiltered}
        onSelectEmptyFiltered={handleSelectEmptyFiltered}
        onClearMultiSelection={handleClearMultiSelection}
        onExitMultiSelectMode={handleExitMultiSelectMode}
        onStartMultiPutaway={() => {
          if (selectedMultiStats.putawayEligibleList.length > 0) {
            setPreviewPutawaySources(selectedMultiStats.putawayEligibleList);
          }
        }}
        onStartMultiReplenish={() => {
          if (selectedMultiStats.replenishEligibleList.length > 0) {
            setReplenishTargetLocations(selectedMultiStats.replenishEligibleList);
          }
        }}
        onOpenMultiRelocation={handleOpenMultiRelocation}
        onOpenMultiPurge={() => handleOpenMultiPurge()}
        activePutawayBySource={activePutawayBySource}
        reservedDestQtyMap={reservedDestQtyMap}
        config={config}
        allSlots={allSlots}
        slotByLokasi={slotByLokasi}
        selectedBuildingId={selectedBuildingId}
        onOpenRackUnitsSetup={(zId) => handleOpenSetupModal('RACK_UNITS', zId)}
      />

      {/* ============================================================================
          4 & 5 (DESKTOP >= md): FILTER TOOLBAR, MULTI-SELECT & GRID/TABLE VISUALIZATION
          ============================================================================ */}
      <div className="hidden md:block space-y-4">
      <div className="bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-3.5 space-y-3 min-w-0 max-w-full overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 min-w-0">
          {/* Search Input */}
          <div className="relative w-full lg:flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari Kode Rak (A001, B005) / Kategori (Dress, Bottom) / SKU Produk..."
              className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Right Controls: Category Select, Count Badge, View Mode, Pilih Banyak */}
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto min-w-0">
            <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#0E1420] tabular-nums">
              {filteredSlots.length.toLocaleString('id-ID')} rak tampil
            </span>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full sm:w-auto max-w-full px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer truncate"
            >
              <option value="ALL">Semua Kategori ({availableCategories.length})</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  Kategori: {cat}
                </option>
              ))}
            </select>

            {/* View Mode Toggle: Denah 2D | Tampak Rak | Grid | Tabel */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0E1420] rounded-xl border border-slate-200 dark:border-slate-800 flex-1 sm:flex-initial">
              {onOpenFloorplan2D && (
                <button
                  type="button"
                  onClick={onOpenFloorplan2D}
                  className="flex-1 sm:flex-initial justify-center px-2.5 py-1 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap text-indigo-600 dark:text-indigo-400 hover:bg-white dark:hover:bg-slate-800"
                  title="Buka Denah Blueprint 2D & Editor Tata Letak Auto-Sync 3D"
                >
                  <MapIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Denah 2D</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode('VISUAL')}
                className={`flex-1 sm:flex-initial justify-center px-2.5 py-1 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'VISUAL'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Tampilan visual rak bertingkat 3/4 sekat dengan Koli atas & wadah Koli/Box"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Tampak Rak</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('GRID')}
                className={`flex-1 sm:flex-initial justify-center px-2.5 py-1 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'GRID'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('TABLE')}
                className={`flex-1 sm:flex-initial justify-center px-2.5 py-1 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'TABLE'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>Tabel</span>
              </button>
            </div>

            {canMultiSelectRacks && (
              <button
                type="button"
                onClick={() => {
                  if (isMultiSelectMode) {
                    handleExitMultiSelectMode();
                  } else {
                    setIsMultiSelectMode(true);
                  }
                }}
                className={`px-3 py-2 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  isMultiSelectMode || selectedMultiLocs.size > 0
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                    : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
                title="Aktifkan mode pilih banyak rak untuk dikosongkan (Reset 0) atau direlokasi sekaligus"
              >
                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isMultiSelectMode || selectedMultiLocs.size > 0
                    ? `Pilih Banyak (${selectedMultiLocs.size})`
                    : 'Pilih Banyak'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ============================================================================
          4B. STICKY MULTI-SELECT ACTION BAR (Kosongkan Rak / Relokasi Multi-Rak)
          ============================================================================ */}
      {canMultiSelectRacks && (isMultiSelectMode || selectedMultiLocs.size > 0) && (
        <div className="sticky top-2 z-30 bg-white/95 dark:bg-[#131d31]/95 backdrop-blur-md border-2 border-indigo-400/70 dark:border-indigo-700 rounded-2xl p-3 sm:px-4 shadow-lg flex flex-wrap items-center justify-between gap-2.5 animate-in fade-in duration-150">
          <div className="min-w-[240px] flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white font-black text-[11px] font-mono tabular-nums">
                <CheckSquare className="w-3 h-3 shrink-0" />
                <span>{selectedMultiStats.rackCount} rak dipilih</span>
              </span>
              {selectedMultiStats.rackCount > 0 ? (
                <span className="text-slate-600 dark:text-slate-300 font-mono tabular-nums text-[11px] font-bold">
                  {selectedMultiStats.filledRackCount} terisi · {selectedMultiStats.totalSkuCount} SKU ·{' '}
                  {selectedMultiStats.totalQty.toLocaleString('id-ID')} pcs
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                  Klik kartu atau baris rak untuk memilih. Tahan <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-[10px]">Shift</kbd> + klik untuk pilih rentang rak.
                </span>
              )}
            </div>

            {selectedMultiStats.rackCount > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {selectedMultiStats.allSelectedList.slice(0, 8).map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => handleToggleMultiRack(loc, false)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10px] font-mono font-bold cursor-pointer"
                    title={`Klik untuk batalkan pilihan ${loc}`}
                  >
                    <span>{loc}</span>
                    <X className="w-2.5 h-2.5 text-slate-400" />
                  </button>
                ))}
                {selectedMultiStats.allSelectedList.length > 8 && (
                  <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 px-1">
                    +{selectedMultiStats.allSelectedList.length - 8} rak lainnya
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {filteredEmptyTargetSlots.length > 0 && (
              <button
                type="button"
                onClick={handleSelectEmptyFiltered}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-xl cursor-pointer whitespace-nowrap"
                title="Pilih semua rak kosong yang sedang tampil dan siap diisi replenish"
              >
                Pilih Kosong ({filteredEmptyTargetSlots.length})
              </button>
            )}
            {filteredFilledSlots.length > 0 && (
              <button
                type="button"
                onClick={handleSelectFilledFiltered}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-xl cursor-pointer whitespace-nowrap"
                title="Pilih semua rak yang sedang tampil dan memiliki stok (> 0 pcs)"
              >
                Pilih Terisi ({filteredFilledSlots.length})
              </button>
            )}
            {filteredSlots.length > 0 && (
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-xl cursor-pointer whitespace-nowrap"
                title="Pilih semua rak yang sedang tampil di filter"
              >
                Pilih Semua ({filteredSlots.length})
              </button>
            )}
            {selectedMultiLocs.size > 0 && (
              <button
                type="button"
                onClick={handleClearMultiSelection}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-xl cursor-pointer whitespace-nowrap"
              >
                Bersihkan
              </button>
            )}

            {canUsePutaway && selectedMultiStats.putawayEligibleList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPreviewPutawaySources(selectedMultiStats.putawayEligibleList);
                }}
                className="px-3 py-1.5 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
                title="Ambil Tugas Putaway untuk seluruh rak Transit (X) / Kolian (R/V/Z) terpilih"
              >
                <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                <span>Tugas Putaway ({selectedMultiStats.putawayEligibleList.length} rak)</span>
              </button>
            )}

            {selectedMultiStats.replenishEligibleList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setReplenishTargetLocations(selectedMultiStats.replenishEligibleList);
                }}
                className={`px-3 py-1.5 text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  canUsePutaway && selectedMultiStats.putawayEligibleList.length > 0
                    ? 'bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs'
                }`}
                title="Cari rekomendasi barang dari Koli yang stok rak utamanya kosong atau tipis untuk mengisi rak terpilih"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Isi dari Koli ({selectedMultiStats.replenishEligibleList.length} rak)</span>
              </button>
            )}

            {canRelocateRack && (
              <button
                type="button"
                disabled={selectedMultiStats.filledRackCount === 0}
                onClick={handleOpenMultiRelocation}
                className="px-3 py-1.5 text-xs font-extrabold bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                title="Pindahkan isi seluruh rak terpilih ke satu rak tujuan (#OUT + #IN)"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Pindah ke Rak ({selectedMultiStats.filledRackCount})</span>
              </button>
            )}

            {userIsSuperadmin && (
              <button
                type="button"
                disabled={selectedMultiLocs.size === 0}
                onClick={() => handleOpenMultiPurge()}
                className="px-3.5 py-1.5 text-xs font-extrabold bg-rose-600 hover:bg-rose-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shadow-xs"
                title="Kosongkan & reset stok seluruh rak terpilih ke 0 (hapus log lokasi + backup JSON)"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Kosongkan Rak ({selectedMultiLocs.size})</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExitMultiSelectMode}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Tutup mode pilih banyak"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ============================================================================
          5. MAIN RACK VISUALIZATION (GRID MODE OR TABLE MODE)
          ============================================================================ */}
      {filteredSlots.length === 0 ? (
        <div className="py-16 text-center space-y-3 bg-white dark:bg-[#161F30] border border-slate-200 dark:border-slate-800 rounded-2xl px-4">
          <MapPin className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
          <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
            {selectedArea === 'ON_PROGRESS' || selectedArea === 'OnProgress'
              ? 'Belum Ada Stok Virtual di Area OnProgress'
              : activeBuildingMeta && buildingScopedSlots.length === 0
                ? `Belum Ada Zona Rak di ${activeBuildingMeta.shortName}`
                : 'Tidak Ada Lokasi Rak yang Sesuai Filter'}
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {selectedArea === 'ON_PROGRESS' || selectedArea === 'OnProgress'
              ? 'Lokasi NEW001–NEW999 dan BIS001–BIS999 memiliki kapasitas tanpa batas dan akan tampil otomatis begitu ada scan stok masuk.'
              : activeBuildingMeta && buildingScopedSlots.length === 0
                ? `Denah 3D dan daftar kapasitas rak dikelola terpisah di pengaturan kapasitas (tersinkron ke database). Tambahkan prefix atau zona rak agar tampil di ${activeBuildingMeta.shortName}.`
                : 'Coba ubah filter status kapasitas, pilih "Semua Zona", atau tambahkan lokasi baru melalui tombol Setup Kapasitas.'}
          </p>
          {activeBuildingMeta && buildingScopedSlots.length === 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setNewZoneWarehouseId(activeBuildingMeta.id);
                  handleOpenSetupModal('ADD_ZONE');
                }}
                className="px-4 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Zona Rak ke {activeBuildingMeta.shortName}</span>
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'VISUAL' ? (
        <RackVisualElevationView
          config={config}
          filteredSlots={filteredSlots}
          allSlots={allSlots}
          slotByLokasi={slotByLokasi}
          selectedBuildingId={selectedBuildingId}
          canMultiSelectRacks={canMultiSelectRacks}
          isMultiSelectMode={isMultiSelectMode}
          selectedMultiLocs={selectedMultiLocs}
          activePutawayBySource={activePutawayBySource}
          reservedDestQtyMap={reservedDestQtyMap}
          canManageCapacityConfig={canManageCapacityConfig}
          onSelectRack={(loc) => setSelectedRackLokasi(loc)}
          onToggleMultiRack={(loc, shift) => handleToggleMultiRack(loc, Boolean(shift))}
          onOpenRackUnitsSetup={(zId) => handleOpenSetupModal('RACK_UNITS', zId)}
        />
      ) : viewMode === 'GRID' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 2xl:grid-cols-12 min-[2200px]:grid-cols-14 gap-2">
          {filteredSlots.map((slot) => {
            const activePct = slot.fillPercent;
            const activeQty = slot.currentQty;
            const activeStatus = slot.status;
            const vis = getStatusVisual(activeStatus);
            const clampedHeightPct = slot.isUnlimitedCapacity ? (activeQty > 0 ? 100 : 0) : Math.min(100, Math.max(0, activePct));
            const hasPendingTask = simulationMoves.length > 0 && slot.simulatedQty !== slot.currentQty;
            const upperLoc = slot.lokasi.toUpperCase();
            const isMultiSelected = selectedMultiLocs.has(upperLoc);

            return (
              <div
                key={slot.lokasi}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  if (isMultiSelectMode || e.ctrlKey || e.metaKey || (e.shiftKey && canMultiSelectRacks)) {
                    handleToggleMultiRack(upperLoc, e.shiftKey);
                  } else {
                    setSelectedRackLokasi(slot.lokasi);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isMultiSelectMode) {
                      handleToggleMultiRack(upperLoc, e.shiftKey);
                    } else {
                      setSelectedRackLokasi(slot.lokasi);
                    }
                  }
                }}
                className={`group relative overflow-hidden rounded-xl border bg-white dark:bg-[#131d31] p-2.5 text-left transition-all duration-150 hover:border-indigo-400 dark:hover:border-indigo-500 cursor-pointer flex flex-col justify-between min-h-[104px] select-none ${
                  isMultiSelected
                    ? 'ring-2 ring-indigo-600 dark:ring-amber-400 border-indigo-600 dark:border-amber-400'
                    : vis.cardBorder
                }`}
              >
                {/* Top row: Checkbox + Rack Code & Percentage */}
                <div className="flex items-start justify-between gap-1 w-full">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black font-mono text-slate-900 dark:text-white tracking-tight flex items-center gap-1">
                      {canMultiSelectRacks && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleMultiRack(upperLoc, e.shiftKey);
                          }}
                          className={`shrink-0 rounded transition-opacity cursor-pointer ${
                            isMultiSelectMode || isMultiSelected
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                          }`}
                          title={isMultiSelected ? `Batalkan pilih ${slot.lokasi}` : `Pilih ${slot.lokasi}`}
                          aria-label={`Pilih rak ${slot.lokasi}`}
                        >
                          {isMultiSelected ? (
                            <CheckSquare className="w-3.5 h-3.5 text-indigo-600 dark:text-amber-400" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-slate-400 hover:text-indigo-600 dark:hover:text-amber-400" />
                          )}
                        </button>
                      )}
                      <span className="truncate">{slot.lokasi}</span>
                      {activePutawayBySource.has(upperLoc) && (
                        <span
                          className="text-[8.5px] font-black font-mono px-1 py-0.2 rounded bg-cyan-100 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-300 border border-cyan-300 dark:border-cyan-700 shrink-0"
                          title={`Sedang Putaway (${activePutawayBySource.get(upperLoc)?.invoice_putaway})`}
                        >
                          PUTAWAY
                        </span>
                      )}
                      {(reservedDestQtyMap.get(upperLoc) || 0) > 0 && (
                        <span
                          className="text-[8.5px] font-black font-mono px-1 py-0.2 rounded bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 shrink-0"
                          title={`${reservedDestQtyMap.get(upperLoc)} pcs di-reserve tugas Putaway aktif`}
                        >
                          +{reservedDestQtyMap.get(upperLoc)} res
                        </span>
                      )}
                      {hasPendingTask && (
                        <span
                          className="text-[9px] font-black font-mono px-1 rounded bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300"
                          title={`Ada antrean tugas: ${slot.simulatedQty > slot.currentQty ? `+${slot.simulatedQty - slot.currentQty}` : `-${slot.currentQty - slot.simulatedQty}`} pcs`}
                        >
                          {slot.simulatedQty > slot.currentQty
                            ? `+${slot.simulatedQty - slot.currentQty}`
                            : `-${slot.currentQty - slot.simulatedQty}`}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[92px]">
                      {slot.category}
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-black font-mono tabular-nums shrink-0 ${vis.textColor}`}
                  >
                    {slot.isUnlimitedCapacity ? '∞' : `${activePct}%`}
                  </span>
                </div>

                {/* Middle / Bottom: Progress Bar & Exact Pcs Counter */}
                <div className="mt-2.5 w-full space-y-1.5">
                  <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full origin-left transition-transform duration-200 ${vis.barBg}`}
                      style={{
                        transform: `scaleX(${clampedHeightPct / 100})`,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {slot.isUnlimitedCapacity ? `${activeQty} pcs` : `${activeQty}/${slot.maxCapacity}`}
                    </span>
                    <span className={activeStatus === 'OVERLOAD' ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-slate-400'}>
                      {activeStatus === 'OVERLOAD'
                        ? 'OVER'
                        : slot.isUnlimitedCapacity
                        ? slot.skuCount > 0
                          ? `${slot.skuCount} SKU`
                          : 'Virtual'
                        : slot.skuCount > 0
                        ? `${slot.skuCount} SKU`
                        : 'Kosong'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* TABLE MODE */
        <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {/* NATIVE MOBILE APP LIST (< md) */}
          <div className="block md:hidden">
            {canMultiSelectRacks && filteredSlots.length > 0 && (
              <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-[#0E1420] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const allVisibleSelected =
                      filteredSlots.length > 0 &&
                      filteredSlots.every((s) => selectedMultiLocs.has(s.lokasi.toUpperCase()));
                    if (allVisibleSelected) {
                      setSelectedMultiLocs((prev) => {
                        const next = new Set(prev);
                        for (const s of filteredSlots) next.delete(s.lokasi.toUpperCase());
                        return next;
                      });
                    } else {
                      handleSelectAllFiltered();
                    }
                  }}
                  className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {filteredSlots.length > 0 &&
                  filteredSlots.every((s) => selectedMultiLocs.has(s.lokasi.toUpperCase())) ? (
                    <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-amber-400" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400" />
                  )}
                  <span>Pilih Semua ({filteredSlots.length})</span>
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {selectedMultiLocs.size > 0 ? `${selectedMultiLocs.size} dipilih` : `${filteredSlots.length} rak`}
                </span>
              </div>
            )}
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredSlots.map((slot) => {
                const vis = getStatusVisual(slot.status);
                const isEditingThis = inlineEditingLoc === slot.lokasi;
                const upperLoc = slot.lokasi.toUpperCase();
                const isMultiSelected = selectedMultiLocs.has(upperLoc);
                return (
                  <div
                    key={`m-${slot.lokasi}`}
                    className={`px-3.5 py-3 space-y-2 transition-colors ${
                      isMultiSelected
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                        : slot.status === 'OVERLOAD'
                        ? 'bg-rose-50/40 dark:bg-rose-950/15'
                        : ''
                    }`}
                  >
                    {/* Line 1: Checkbox + Rack Code + Badges + Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {canMultiSelectRacks && (
                          <button
                            type="button"
                            onClick={(e) => handleToggleMultiRack(upperLoc, e.shiftKey)}
                            className="mt-0.5 inline-flex items-center justify-center shrink-0 cursor-pointer"
                            title={isMultiSelected ? `Batalkan pilih ${slot.lokasi}` : `Pilih ${slot.lokasi}`}
                          >
                            {isMultiSelected ? (
                              <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-amber-400" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedRackLokasi(slot.lokasi)}
                              className="font-mono font-black text-sm text-slate-900 dark:text-white active:opacity-70 cursor-pointer"
                            >
                              {slot.lokasi}
                              {slot.isOverridden && (
                                <span className="ml-0.5 text-[11px] font-normal text-amber-600 dark:text-amber-400">*</span>
                              )}
                            </button>
                            {activePutawayBySource.has(upperLoc) && (
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-300 border border-cyan-300 dark:border-cyan-700">
                                PUTAWAY
                              </span>
                            )}
                            {(reservedDestQtyMap.get(upperLoc) || 0) > 0 && (
                              <span className="text-[9px] font-black px-1 py-0.5 rounded bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
                                +{reservedDestQtyMap.get(upperLoc)} res
                              </span>
                            )}
                            {slot.isInactive && (
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                NON-AKTIF
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {slot.area} · <span className="font-semibold text-slate-700 dark:text-slate-300">{slot.category}</span> · <span className="font-mono tabular-nums">{slot.skuCount} SKU</span>
                          </div>
                        </div>
                      </div>
                      <span className={`text-[11px] font-extrabold shrink-0 ${vis.textColor}`}>
                        {vis.label}
                      </span>
                    </div>

                    {/* Line 2: Capacity Progress Bar */}
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full origin-left transition-transform duration-200 ${vis.barBg}`}
                          style={{
                            transform: `scaleX(${slot.isUnlimitedCapacity ? (slot.currentQty > 0 ? 1 : 0) : Math.min(1, slot.fillPercent / 100)})`,
                          }}
                        />
                      </div>
                      <span className={`text-xs font-mono tabular-nums font-extrabold shrink-0 ${vis.textColor}`}>
                        {slot.isUnlimitedCapacity ? '∞' : `${slot.fillPercent}%`}
                      </span>
                    </div>

                    {/* Line 3: Compact 3-Metric Strip */}
                    <div className="grid grid-cols-3 gap-1.5 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-[11px]">
                      <div>
                        <div className="text-[10px] text-slate-400">Terisi</div>
                        <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {slot.currentQty.toLocaleString('id-ID')} pcs
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Kapasitas Max</div>
                        <div className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                          {slot.isUnlimitedCapacity ? 'Tanpa Batas' : `${slot.maxCapacity.toLocaleString('id-ID')} pcs`}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400">Sisa Ruang</div>
                        <div className="font-mono tabular-nums font-bold">
                          {slot.isUnlimitedCapacity ? (
                            <span className="text-sky-600 dark:text-sky-400">Tanpa Batas</span>
                          ) : slot.overCapacityQty > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400">+{slot.overCapacityQty} over</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">{slot.availableSpace} pcs</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Optional Inline Capacity Editor on Mobile */}
                    {isEditingThis && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                        <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">Ubah Max:</span>
                        <div className="flex items-center gap-1.5">
                          <NumberInput
                            min={1}
                            value={inlineEditCap}
                            selectOnFocus
                            onValueChange={(val) => setInlineEditCap(Math.max(1, val))}
                            className="w-20 h-8 px-2 text-right text-xs font-mono border border-amber-500 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleSaveSingleRackOverride(
                                slot.lokasi,
                                inlineEditCap,
                                slot.category,
                                slot.area
                              )
                            }
                            className="h-8 px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Simpan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlineEditingLoc(null)}
                            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 inline-flex items-center justify-center cursor-pointer"
                            title="Batal"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Line 4: Touch Action Bar */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        {canRelocateRack && slot.currentQty > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setRelocationInitialFromLocations([]);
                              setRelocationInitialFromLoc(slot.lokasi);
                              setIsRelocationModalOpen(true);
                            }}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Relokasi</span>
                          </button>
                        )}
                        {canManageCapacityConfig && !slot.isUnlimitedCapacity && !isEditingThis && (
                          <button
                            type="button"
                            onClick={() => {
                              setInlineEditingLoc(slot.lokasi);
                              setInlineEditCap(slot.maxCapacity);
                            }}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Max</span>
                          </button>
                        )}
                        {userIsSuperadmin && slot.currentQty > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenMultiPurge([upperLoc])}
                            className="h-8 w-8 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center cursor-pointer"
                            title={`Kosongkan rak ${slot.lokasi}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedRackLokasi(slot.lokasi)}
                        className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                      >
                        Detail Rak
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* DESKTOP TABLE (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full lg:table-fixed text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1420] text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                  {canMultiSelectRacks && (
                    <th className="py-2.5 px-3 w-10 lg:w-[4%] text-center">
                      <button
                        type="button"
                        onClick={() => {
                          const allVisibleSelected =
                            filteredSlots.length > 0 &&
                            filteredSlots.every((s) => selectedMultiLocs.has(s.lokasi.toUpperCase()));
                          if (allVisibleSelected) {
                            setSelectedMultiLocs((prev) => {
                              const next = new Set(prev);
                              for (const s of filteredSlots) next.delete(s.lokasi.toUpperCase());
                              return next;
                            });
                          } else {
                            handleSelectAllFiltered();
                          }
                        }}
                        className="inline-flex items-center justify-center cursor-pointer text-slate-500 hover:text-indigo-600 dark:hover:text-amber-400"
                        title="Pilih / batalkan semua rak yang tampil"
                      >
                        {filteredSlots.length > 0 &&
                        filteredSlots.every((s) => selectedMultiLocs.has(s.lokasi.toUpperCase())) ? (
                          <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-amber-400" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                  )}
                  <th className="py-2.5 px-3.5 lg:w-[10%]">KODE RAK</th>
                  <th className="py-2.5 px-3.5 lg:w-[18%]">AREA &amp; KATEGORI</th>
                  <th className="py-2.5 px-3.5 lg:w-[10%] text-right">TERISI (PCS)</th>
                  <th className="py-2.5 px-3.5 lg:w-[11%] text-right">KAPASITAS MAX</th>
                  <th className="py-2.5 px-3.5 lg:w-[11%] text-right">SISA RUANG</th>
                  <th className="py-2.5 px-3.5 lg:w-[16%]">PERSENTASE TERISI</th>
                  <th className="py-2.5 px-3.5 lg:w-[7%] text-right">SKU</th>
                  <th className="py-2.5 px-3.5 lg:w-[8%]">STATUS</th>
                  <th className="py-2.5 px-3.5 lg:w-[9%] text-right">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {filteredSlots.map((slot) => {
                  const vis = getStatusVisual(slot.status);
                  const isEditingThis = inlineEditingLoc === slot.lokasi;
                  const upperLoc = slot.lokasi.toUpperCase();
                  const isMultiSelected = selectedMultiLocs.has(upperLoc);
                  return (
                    <tr
                      key={slot.lokasi}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                        isMultiSelected
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                          : slot.status === 'OVERLOAD'
                          ? 'bg-rose-50/40 dark:bg-rose-950/15'
                          : ''
                      }`}
                    >
                      {canMultiSelectRacks && (
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={(e) => handleToggleMultiRack(upperLoc, e.shiftKey)}
                            className="inline-flex items-center justify-center cursor-pointer"
                            title={isMultiSelected ? `Batalkan pilih ${slot.lokasi}` : `Pilih ${slot.lokasi}`}
                          >
                            {isMultiSelected ? (
                              <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-amber-400" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 hover:text-indigo-600 dark:hover:text-amber-400" />
                            )}
                          </button>
                        </td>
                      )}
                      <td className="py-2.5 px-3.5 font-mono font-black text-slate-900 dark:text-white">
                        <button
                          type="button"
                          onClick={() => setSelectedRackLokasi(slot.lokasi)}
                          className="hover:underline cursor-pointer flex items-center gap-1.5"
                        >
                          <span>{slot.lokasi}</span>
                          {activePutawayBySource.has(upperLoc) && (
                            <span
                              className="text-[9px] font-black px-1.5 py-0.2 rounded bg-cyan-100 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-300 border border-cyan-300 dark:border-cyan-700"
                              title={`Sedang Putaway (${activePutawayBySource.get(upperLoc)?.invoice_putaway})`}
                            >
                              PUTAWAY
                            </span>
                          )}
                          {(reservedDestQtyMap.get(upperLoc) || 0) > 0 && (
                            <span
                              className="text-[9px] font-black px-1 py-0.2 rounded bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300"
                              title={`${reservedDestQtyMap.get(upperLoc)} pcs di-reserve tugas Putaway aktif`}
                            >
                              +{reservedDestQtyMap.get(upperLoc)} res
                            </span>
                          )}
                          {slot.isInactive && (
                            <span
                              className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700"
                              title="Lokasi ditandai Non-Aktif namun masih berisi stok fisik. Pindahkan stoknya lewat Tarik WH 2 → Koli atau Relokasi."
                            >
                              NON-AKTIF
                            </span>
                          )}
                          {slot.isOverridden && (
                            <span
                              className="text-[10px] font-normal text-amber-600 dark:text-amber-400"
                              title="Kapasitas spesifik per rak"
                            >
                              *
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-600 dark:text-slate-300">
                        <span>{slot.area}</span>
                        <span aria-hidden="true"> · </span>
                        <strong className="text-slate-900 dark:text-white">{slot.category}</strong>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {slot.currentQty.toLocaleString('id-ID')} pcs
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                        {isEditingThis ? (
                          <div className="inline-flex items-center gap-1 justify-end">
                            <NumberInput
                              min={1}
                              value={inlineEditCap}
                              selectOnFocus
                              onValueChange={(val) => setInlineEditCap(Math.max(1, val))}
                              className="w-16 px-2 py-1 text-right text-xs font-mono border border-amber-500 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveSingleRackOverride(
                                  slot.lokasi,
                                  inlineEditCap,
                                  slot.category,
                                  slot.area
                                )
                              }
                              className="p-1 text-emerald-600 hover:text-emerald-500 cursor-pointer"
                              title="Simpan"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlineEditingLoc(null)}
                              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                              title="Batal"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-700 dark:text-slate-300">
                            {slot.isUnlimitedCapacity ? 'Tanpa Batas' : `${slot.maxCapacity.toLocaleString('id-ID')} pcs`}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                        {slot.isUnlimitedCapacity ? (
                          <span className="text-sky-600 dark:text-sky-400 font-bold">
                            Tanpa Batas
                          </span>
                        ) : slot.overCapacityQty > 0 ? (
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            +{slot.overCapacityQty} overload
                          </span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {slot.availableSpace} pcs
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full origin-left transition-transform duration-200 ${vis.barBg}`}
                              style={{
                                transform: `scaleX(${slot.isUnlimitedCapacity ? (slot.currentQty > 0 ? 1 : 0) : Math.min(1, slot.fillPercent / 100)})`,
                              }}
                            />
                          </div>
                          <span
                            className={`w-11 text-right font-mono tabular-nums font-bold ${vis.textColor}`}
                          >
                            {slot.isUnlimitedCapacity ? '∞' : `${slot.fillPercent}%`}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {slot.skuCount}
                      </td>
                      <td className="py-2.5 px-3.5">
                        <span className={`font-bold ${vis.textColor}`}>{vis.label}</span>
                      </td>
                      <td className="py-2.5 px-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canRelocateRack && slot.currentQty > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setRelocationInitialFromLocations([]);
                                setRelocationInitialFromLoc(slot.lokasi);
                                setIsRelocationModalOpen(true);
                              }}
                              className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 rounded-lg cursor-pointer"
                              title={`Relokasi isi rak ${slot.lokasi} ke rak lain`}
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {userIsSuperadmin && slot.currentQty > 0 && (
                            <button
                              type="button"
                              onClick={() => handleOpenMultiPurge([upperLoc])}
                              className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg cursor-pointer"
                              title={`Kosongkan rak ${slot.lokasi} (Reset ke 0)`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManageCapacityConfig && !slot.isUnlimitedCapacity && (
                            <button
                              type="button"
                              onClick={() => {
                                setInlineEditingLoc(slot.lokasi);
                                setInlineEditCap(slot.maxCapacity);
                              }}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Ubah kapasitas maksimal rak ini"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedRackLokasi(slot.lokasi)}
                            className="px-2.5 py-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            Detail
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Footer note */}
      <div className="flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-400 px-2 gap-1">
        <span>
          Menampilkan <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-300">{filteredSlots.length}</strong> dari{' '}
          <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-300">{allSlots.length}</strong> titik lokasi rak gudang. Klik kartu rak untuk melihat isi SKU, relokasi stok antar rak, rekomendasi rak kosong terdekat, dan ubah kapasitas.
        </span>
        <span>Terhubung langsung ke stok fisik nyata (stok_real_fisik &amp; log_produk)</span>
      </div>
      </div>

      {/* ============================================================================
          6. RACK DETAIL: NATIVE SLIDE-UP BOTTOM SHEET (MOBILE) / CENTERED MODAL (DESKTOP)
          ============================================================================ */}
      {selectedSlot && (
        <div
          onClick={() => setSelectedRackLokasi(null)}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 md:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full md:max-w-5xl max-h-[92dvh] md:max-h-[90vh] bg-white dark:bg-[#131d31] rounded-t-3xl md:rounded-2xl shadow-2xl border-t md:border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden animate-in slide-in-from-bottom md:zoom-in-95 duration-200"
          >
            {/* Mobile Sheet Drag Handle */}
            <div className="md:hidden pt-2.5 pb-1 flex justify-center bg-slate-50/70 dark:bg-[#0E1420] shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Modal Header */}
            <div className="px-4 py-3 md:px-6 md:py-4 border-b border-slate-200 dark:border-slate-800 flex items-start md:items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#0E1420] shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xl md:text-2xl font-black font-mono text-slate-900 dark:text-white">
                    {selectedSlot.storageType === 'KOLI_BOX'
                      ? selectedSlot.area.toUpperCase() === 'TRANSIT'
                        ? `Transit ${selectedSlot.lokasi}`
                        : `Koli ${selectedSlot.lokasi}`
                      : `Rak ${selectedSlot.lokasi}`}
                  </span>
                  <span
                    className={`text-xs md:text-sm font-extrabold ${
                      getStatusVisual(selectedSlot.status).textColor
                    }`}
                  >
                    {selectedSlot.isUnlimitedCapacity
                      ? '· Stok Virtual (Tanpa Batas)'
                      : `· ${getStatusVisual(selectedSlot.status).label} (${selectedSlot.fillPercent}%)`}
                  </span>
                </div>
                <div className="text-[11px] md:text-xs text-slate-500 dark:text-slate-400 mt-0.5 md:mt-1 truncate">
                  <span>{selectedSlot.area}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{selectedSlot.category}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-300">
                    {selectedSlot.isUnlimitedCapacity
                      ? `${selectedSlot.skuCount} SKU (${selectedSlot.currentQty} pcs · Tanpa Batas)`
                      : `${selectedSlot.skuCount} SKU (${selectedSlot.currentQty}/${selectedSlot.maxCapacity} pcs)`}
                  </span>
                </div>
              </div>

              {/* Mobile Close Button Only (Mobile actions live in thumb-zone footer!) */}
              <button
                type="button"
                onClick={() => setSelectedRackLokasi(null)}
                className="md:hidden w-9 h-9 rounded-xl text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Desktop Action Header Buttons */}
              <div className="hidden md:flex flex-wrap items-center gap-2">
                {canUsePutaway && selectedSlotPutawayInfo.isEligibleSource && (
                  <>
                    {selectedSlotPutawayInfo.activeTask ? (
                      <button
                        type="button"
                        onClick={() => {
                          const t = selectedSlotPutawayInfo.activeTask!;
                          setSelectedRackLokasi(null);
                          saveActivePutawaySession({
                            taskId: t.id,
                            task: t,
                            activeTargetLoc: '',
                            rekapCatatan: t.catatan || '',
                            isMinimized: false,
                            timestamp: Date.now(),
                          });
                          setActivePutawayTask(t);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                        title={`Ikut bantu mengerjakan Tugas Putaway ${selectedSlotPutawayInfo.activeTask.invoice_putaway}`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Bantu Kerjakan Putaway</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const loc = selectedSlot.lokasi;
                          setSelectedRackLokasi(null);
                          setPreviewPutawaySources([loc]);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                        title={`Ambil Tugas Putaway untuk isi rak ${selectedSlot.lokasi}`}
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>Ambil Tugas Putaway</span>
                      </button>
                    )}
                    {selectedSlotPutawayInfo.activeTask &&
                      selectedSlotPutawayInfo.unclaimedQty > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const loc = selectedSlot.lokasi;
                            setSelectedRackLokasi(null);
                            setPreviewPutawaySources([loc]);
                          }}
                          className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer flex items-center gap-1.5"
                          title="Ada stok baru masuk yang belum termasuk tugas berjalan"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Putaway Sisa Baru (+{selectedSlotPutawayInfo.unclaimedQty} pcs)</span>
                        </button>
                      )}
                  </>
                )}

                {selectedSlotReplenishEligible && (
                  <button
                    type="button"
                    onClick={() => {
                      const loc = selectedSlot.lokasi;
                      setSelectedRackLokasi(null);
                      setReplenishTargetLocations([loc]);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                    title={`Cari rekomendasi produk dari Koli untuk mengisi rak ${selectedSlot.lokasi}`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Replenish dari Koli</span>
                  </button>
                )}

                {userIsSuperadmin && selectedSlot.currentQty > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(selectedSlotPutawayInfo.activeTask)}
                    onClick={() => {
                      const loc = selectedSlot.lokasi.toUpperCase();
                      setSelectedRackLokasi(null);
                      handleOpenMultiPurge([loc]);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                    title={
                      selectedSlotPutawayInfo.activeTask
                        ? 'Sedang dalam Tugas Putaway aktif'
                        : 'Kosongkan seluruh stok rak ini ke 0 (Reset Log Lokasi)'
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Kosongkan (Reset 0)</span>
                  </button>
                )}
                {selectedSlotReplenishEligible && (
                <button
                  type="button"
                  onClick={() => {
                    const loc = selectedSlot.lokasi;
                    setSelectedRackLokasi(null);
                    setReplenishTargetLocations([loc]);
                  }}
                  className="flex-1 min-h-[44px] px-3 rounded-xl text-xs font-extrabold bg-indigo-600 text-white flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Replenish Koli</span>
                </button>
              )}

              {canRelocateRack && selectedSlot.currentQty > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(selectedSlotPutawayInfo.activeTask)}
                    onClick={() => {
                      const loc = selectedSlot.lokasi;
                      setSelectedRackLokasi(null);
                      setRelocationInitialFromLocations([]);
                      setRelocationInitialFromLoc(loc);
                      setIsRelocationModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                    title={
                      selectedSlotPutawayInfo.activeTask
                        ? 'Sedang dalam Tugas Putaway aktif'
                        : 'Pindahkan isi rak ini ke lokasi lain'
                    }
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Relokasi Rak Ini</span>
                  </button>
                )}
                {onOpenPrintModal && (
                  <button
                    type="button"
                    onClick={() => {
                      const loc = selectedSlot.lokasi;
                      setSelectedRackLokasi(null);
                      onOpenPrintModal(loc);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak / Ekspor Isi Rak Ini</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedRackLokasi(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Mobile Segmented Tab Switcher inside Rack Bottom Sheet */}
            <div className="md:hidden px-4 py-2 bg-white dark:bg-[#131d31] border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0E1420]">
                {(
                  [
                    { id: 'produk' as const, label: `Produk (${selectedSlot.items.length})` },
                    { id: 'saran' as const, label: `Saran (${recommendedRacks.length})` },
                    { id: 'riwayat' as const, label: 'Riwayat' },
                    ...(canManageCapacityConfig ? [{ id: 'atur' as const, label: 'Atur' }] : []),
                  ]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMobileDetailTab(t.id)}
                    className={`py-2 px-1.5 rounded-lg text-[11px] font-extrabold text-center transition-all cursor-pointer truncate ${
                      mobileDetailTab === t.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-4 md:p-6 overflow-y-auto space-y-4 md:space-y-5 flex-1">
              {/* Top Row: Capacity Meter + Quick Capacity Override */}
              <div className={`grid grid-cols-1 lg:grid-cols-12 gap-4 ${mobileDetailTab === 'produk' || mobileDetailTab === 'atur' ? '' : 'hidden md:grid'}`}>
                {/* Capacity Visual Meter */}
                <div
                  className={`${
                    canManageCapacityConfig ? 'lg:col-span-5' : 'lg:col-span-12'
                  } ${mobileDetailTab === 'atur' ? 'hidden md:flex' : 'flex'} p-3.5 md:p-4 rounded-2xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 flex-col justify-between space-y-2.5 md:space-y-3`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      {selectedSlot.isUnlimitedCapacity ? 'Total Stok Virtual Saat Ini' : 'Keterisian Fisik Saat Ini'}
                    </span>
                    <span className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
                      {selectedSlot.isUnlimitedCapacity
                        ? `${selectedSlot.currentQty} pcs (Tanpa Batas)`
                        : `${selectedSlot.currentQty} / ${selectedSlot.maxCapacity} pcs (${selectedSlot.fillPercent}%)`}
                    </span>
                  </div>
                  <div className="h-3.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full origin-left transition-transform duration-200 ${
                        getStatusVisual(selectedSlot.status).barBg
                      }`}
                      style={{
                        transform: `scaleX(${selectedSlot.isUnlimitedCapacity ? (selectedSlot.currentQty > 0 ? 1 : 0) : Math.min(1, selectedSlot.fillPercent / 100)})`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                    {selectedSlot.isUnlimitedCapacity ? (
                      <span className="font-sans text-sky-700 dark:text-sky-300 font-semibold">
                        Lokasi virtual OnProgress — penanda produk dalam proses agar tidak terbaca kosong/sold.
                      </span>
                    ) : selectedSlot.overCapacityQty > 0 ? (
                      <span className="text-rose-600 dark:text-rose-400 font-bold">
                        Melebihi kapasitas sebanyak +{selectedSlot.overCapacityQty} pcs!
                      </span>
                    ) : (
                      <span>
                        Sisa ruang tersedia:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {selectedSlot.availableSpace} pcs
                        </strong>
                      </span>
                    )}
                    <span>{selectedSlot.isUnlimitedCapacity ? 'Max: ∞' : `Max: ${selectedSlot.maxCapacity} pcs`}</span>
                  </div>
                </div>

                {/* Quick Edit Capacity for this Specific Rack */}
                {canManageCapacityConfig && !selectedSlot.isUnlimitedCapacity && (
                  <div className={`lg:col-span-7 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex-col justify-between space-y-3 ${mobileDetailTab === 'atur' ? 'flex' : 'hidden md:flex'}`}>
                    <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                      Pengaturan Kapasitas Spesifik Rak {selectedSlot.lokasi}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Kapasitas Max (Pcs)
                        </label>
                        <NumberInput
                          min={1}
                          value={editCapValue}
                          selectOnFocus
                          onValueChange={(val) => setEditCapValue(Math.max(1, val))}
                          className="w-full px-3 py-2 text-xs font-mono font-bold tabular-nums bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Kategori Produk
                        </label>
                        <input
                          type="text"
                          value={editCatValue}
                          onChange={(e) => setEditCatValue(e.target.value)}
                          placeholder="Dress / Bottom / Top / Sale"
                          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <button
                          type="button"
                          disabled={isSavingConfig}
                          onClick={() =>
                            handleSaveSingleRackOverride(
                              selectedSlot.lokasi,
                              editCapValue,
                              editCatValue,
                              selectedSlot.area,
                              editNotesValue
                            )
                          }
                          className="w-full px-4 py-2 text-xs font-extrabold bg-slate-900 dark:bg-amber-500 text-white dark:text-black rounded-xl hover:opacity-90 cursor-pointer flex items-center justify-center gap-1.5 h-[36px] whitespace-nowrap"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Simpan Rak Ini</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Smart Recommendation: Nearest Empty / Low-Occupancy Racks in Same Category */}
              {recommendedRacks.length > 0 && (
                <div className={`p-3.5 md:p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 space-y-3 ${mobileDetailTab === 'saran' ? 'block' : 'hidden md:block'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      <span>
                        Rekomendasi Rak Kosong / Longgar Terdekat (Kategori: {selectedSlot.category})
                      </span>
                    </div>
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Klik tombol di bawah untuk menyiapkan tugas pindah ke rak tujuan
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {recommendedRacks.map((rec) => (
                      <div
                        key={rec.lokasi}
                        className="p-3 rounded-xl bg-white dark:bg-[#131d31] border border-emerald-200/80 dark:border-slate-800 flex flex-col justify-between gap-2 shadow-2xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                            Rak {rec.lokasi}
                          </span>
                          <span className="font-mono tabular-nums text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            {rec.fillPercent}% ({rec.currentQty}/{rec.maxCapacity} pcs)
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          Sisa ruang tersedia:{' '}
                          <strong className="font-mono text-slate-800 dark:text-slate-200">
                            {rec.availableSpace} pcs
                          </strong>
                        </div>
                        {selectedSlot.currentQty > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSimFromLoc(selectedSlot.lokasi);
                              setSimToLoc(rec.lokasi);
                              setSimSku(selectedSlot.items[0]?.sku || '');
                              setSimQty(
                                Math.min(
                                  selectedSlot.overCapacityQty > 0
                                    ? selectedSlot.overCapacityQty
                                    : selectedSlot.currentQty,
                                  rec.availableSpace
                                )
                              );
                              setIsSimPanelOpen(true);
                              setSelectedRackLokasi(null);
                              onNotify?.(
                                `Form rekomendasi pindah disiapkan: ${selectedSlot.lokasi} → ${rec.lokasi}`,
                                'info'
                              );
                            }}
                            className="mt-1 px-3 py-1.5 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer text-center"
                          >
                            Rekomendasi Pindah ke {rec.lokasi}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Mobile empty state when Saran tab selected but no recommended racks */}
              {recommendedRacks.length === 0 && mobileDetailTab === 'saran' && (
                <div className="md:hidden p-8 text-center rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                  Belum ada rekomendasi rak kosong terdekat untuk kategori ini.
                </div>
              )}

              {/* Bottom Two-Column Layout: Physical Products in Rack (Left) + Recent Scan Logs (Right) */}
              <div className={`grid grid-cols-1 lg:grid-cols-12 gap-5 ${mobileDetailTab === 'produk' || mobileDetailTab === 'riwayat' ? '' : 'hidden md:grid'}`}>
                {/* SKU Items in This Rack */}
                <div className={`lg:col-span-7 space-y-2.5 ${mobileDetailTab === 'produk' ? 'block' : 'hidden md:block'}`}>
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                      Daftar Produk Fisik di Rak {selectedSlot.lokasi} ({selectedSlot.items.length}{' '}
                      SKU)
                    </h4>
                    <span className="text-[11px] font-mono text-slate-500">
                      Total: {selectedSlot.currentQty} pcs
                    </span>
                  </div>
                  {selectedSlot.items.length === 0 ? (
                    <div className="p-6 text-center rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="text-xs text-slate-400">
                        Rak ini sedang kosong (0 pcs).
                      </div>
                      {selectedSlotReplenishEligible && (
                        <button
                          type="button"
                          onClick={() => {
                            const loc = selectedSlot.lokasi;
                            setSelectedRackLokasi(null);
                            setReplenishTargetLocations([loc]);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Cari Rekomendasi Isi dari Koli</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                      {selectedSlot.items.map((item) => (
                        <div
                          key={item.sku}
                          className="p-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {item.nama_produk}{' '}
                              <span className="inline-block ml-1 px-1.5 py-0.5 text-[10px] font-mono font-extrabold rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                Size: {item.size}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                              SKU: {item.sku}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-mono tabular-nums text-sm font-black text-slate-900 dark:text-white">
                              {item.qty} pcs
                            </span>
                            {recommendedRacks[0] && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSimFromLoc(selectedSlot.lokasi);
                                  setSimToLoc(recommendedRacks[0].lokasi);
                                  setSimSku(item.sku);
                                  setSimQty(item.qty);
                                  setIsSimPanelOpen(true);
                                  setSelectedRackLokasi(null);
                                  onNotify?.(
                                    `Item ${item.nama_produk} (${item.size}) disiapkan pada form Rekomendasi Pindah (${selectedSlot.lokasi} → ${recommendedRacks[0].lokasi}).`,
                                    'info'
                                  );
                                }}
                                className="px-2.5 py-1.5 text-[11px] font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 border border-purple-200/70 dark:border-purple-800/50 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/50 cursor-pointer whitespace-nowrap"
                              >
                                Rekomendasi Pindah
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Scan History in This Rack */}
                <div className={`lg:col-span-5 space-y-2.5 ${mobileDetailTab === 'riwayat' ? 'block' : 'hidden md:block'}`}>
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    <History className="w-3.5 h-3.5 text-amber-500" />
                    <span>Riwayat Scan Operator Terakhir di Rak {selectedSlot.lokasi}</span>
                  </div>
                  {loadingRackLogs ? (
                    <div className="p-6 text-xs text-slate-400 border border-slate-200 dark:border-slate-800 rounded-xl">
                      Memuat riwayat scan...
                    </div>
                  ) : rackLogs.length === 0 ? (
                    <div className="p-8 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                      Belum ada riwayat mutasi tercatat untuk lokasi {selectedSlot.lokasi}.
                    </div>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                      {rackLogs.map((log, i) => (
                        <div
                          key={log.id || i}
                          className="p-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-mono font-black ${
                                  log.type === 'IN' || log.type === 'ADJ_IN'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : log.type === 'OUT' || log.type === 'ADJ_OUT'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-blue-600 dark:text-blue-400'
                                }`}
                              >
                                #{log.type}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-bold text-slate-800 dark:text-slate-200 truncate">
                                {log.sku}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                              {log.operator || 'Operator'} ·{' '}
                              {log.created_at
                                ? new Date(log.created_at).toLocaleString('id-ID')
                                : '-'}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                            {log.qty} pcs
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile Sticky Thumb-Zone Action Bar */}
            <div className="md:hidden px-3 py-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1420] flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
              {canUsePutaway && selectedSlotPutawayInfo.isEligibleSource && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedSlotPutawayInfo.activeTask) {
                      const t = selectedSlotPutawayInfo.activeTask;
                      setSelectedRackLokasi(null);
                      saveActivePutawaySession({
                        taskId: t.id,
                        task: t,
                        activeTargetLoc: '',
                        rekapCatatan: t.catatan || '',
                        isMinimized: false,
                        timestamp: Date.now(),
                      });
                      setActivePutawayTask(t);
                    } else {
                      const loc = selectedSlot.lokasi;
                      setSelectedRackLokasi(null);
                      setPreviewPutawaySources([loc]);
                    }
                  }}
                  className="flex-1 min-h-[44px] px-3 rounded-xl text-xs font-extrabold bg-indigo-600 text-white flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ClipboardList className="w-4 h-4 shrink-0" />
                  <span>{selectedSlotPutawayInfo.activeTask ? 'Bantu Putaway' : 'Ambil Putaway'}</span>
                </button>
              )}

              {selectedSlotReplenishEligible && (
                <button
                  type="button"
                  onClick={() => {
                    const loc = selectedSlot.lokasi;
                    setSelectedRackLokasi(null);
                    setReplenishTargetLocations([loc]);
                  }}
                  className="flex-1 min-h-[44px] px-3 rounded-xl text-xs font-extrabold bg-indigo-600 text-white flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Replenish Koli</span>
                </button>
              )}

              {canRelocateRack && selectedSlot.currentQty > 0 && (
                <button
                  type="button"
                  disabled={Boolean(selectedSlotPutawayInfo.activeTask)}
                  onClick={() => {
                    const loc = selectedSlot.lokasi;
                    setSelectedRackLokasi(null);
                    setRelocationInitialFromLocations([]);
                    setRelocationInitialFromLoc(loc);
                    setIsRelocationModalOpen(true);
                  }}
                  className="flex-1 min-h-[44px] px-3 rounded-xl text-xs font-extrabold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowRightLeft className="w-4 h-4 shrink-0" />
                  <span>Relokasi</span>
                </button>
              )}

              {onOpenPrintModal && (
                <button
                  type="button"
                  onClick={() => {
                    const loc = selectedSlot.lokasi;
                    setSelectedRackLokasi(null);
                    onOpenPrintModal(loc);
                  }}
                  className="min-h-[44px] px-3 rounded-xl text-xs font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>Cetak</span>
                </button>
              )}

              {userIsSuperadmin && selectedSlot.currentQty > 0 && (
                <button
                  type="button"
                  disabled={Boolean(selectedSlotPutawayInfo.activeTask)}
                  onClick={() => {
                    const loc = selectedSlot.lokasi.toUpperCase();
                    setSelectedRackLokasi(null);
                    handleOpenMultiPurge([loc]);
                  }}
                  className="min-h-[44px] px-3 rounded-xl text-xs font-extrabold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Kosongkan</span>
                </button>
              )}
            </div>

            {/* Desktop Modal Footer */}
            <div className="hidden md:flex px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 items-center justify-end bg-slate-50/70 dark:bg-[#0E1420] shrink-0">
              <button
                type="button"
                onClick={() => setSelectedRackLokasi(null)}
                className="px-5 py-2 text-xs font-extrabold text-slate-700 dark:text-slate-200 bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 rounded-xl cursor-pointer"
              >
                Tutup Detail Rak
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================
          7. SETUP MODAL (Bulk Zone Setup, Specific Rack Override, Add New Zone/Area)
          ============================================================================ */}
      {isSetupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Setup Kapasitas Rak, Kategori Zona &amp; Lokasi Gudang
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Atur kapasitas maksimal secara massal per zona (A=Dress, B=Bottom, C=Top, D=Sale), tambah area baru, atau ubah spesifik per rak.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSetupModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                title="Tutup Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Tabs (Responsive Grid 2 cols Mobile, 5-Cols Desktop) */}
            <div className="p-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1420] shrink-0">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {[
                  {
                    id: 'ZONES' as const,
                    number: '1',
                    title: 'Setup Zona & Prefix',
                    subtitle: 'Penempatan & Kapasitas',
                  },
                  {
                    id: 'RACK_UNITS' as const,
                    number: '2',
                    title: 'Susunan Rak & Koli',
                    subtitle: 'Sekat 3/4 & Koli Atas',
                  },
                  {
                    id: 'SINGLE_OVERRIDE' as const,
                    number: '3',
                    title: 'Edit Spesifik Rak',
                    subtitle: 'Per Nomor Lokasi',
                  },
                  {
                    id: 'ADD_ZONE' as const,
                    number: '4',
                    title: 'Tambah Prefix Baru',
                    subtitle: 'Rentang / Lokasi Baru',
                  },
                  {
                    id: 'BUFFER_RULES' as const,
                    number: '5',
                    title: 'Buffer & Evakuasi',
                    subtitle: 'Aturan Refill Koli',
                    badge: 'REFILL',
                  },
                  {
                    id: 'BUILDINGS' as const,
                    number: '6',
                    title: 'Gudang & Ruko',
                    subtitle: `${draftBuildings.length} Gedung · ${draftBuildings.reduce((s, b) => s + (b.rukoCount || 1), 0)} Ruko`,
                  },
                ].map((t) => {
                  const isActive = setupTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSetupTab(t.id)}
                      className={`p-2.5 rounded-xl border transition-all text-left flex items-start gap-2.5 cursor-pointer relative overflow-hidden ${
                        isActive
                          ? 'bg-white dark:bg-[#131d31] border-amber-500 shadow-sm ring-1 ring-amber-500/30'
                          : 'bg-slate-100/70 hover:bg-white dark:bg-slate-800/40 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-800/80 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 text-xs font-black transition-colors ${
                          isActive
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.number}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-extrabold truncate block ${
                              isActive
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {t.title}
                          </span>
                          {'badge' in t && t.badge && (
                            <span className="hidden sm:inline-block text-[8px] font-black px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                              {t.badge}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate block mt-0.5">
                          {t.subtitle}
                        </span>
                      </div>

                      {isActive && (
                        <div className="absolute top-0 right-0 w-2 h-2 bg-amber-500 rounded-bl-md" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {setupTab === 'ZONES' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500">
                      Ubah kategori produk, prefix &amp; rentang nomor, serta kapasitas maksimal default untuk Warehouse (A–E), Transit (X), Kolian/Koli (R, V, Z), Blok F (Shopee, TikTok, IGlive, Studio), dan Perbaikan (Cuci CC, Permak PMK, Defect DF, Sortir SORTIR).
                    </span>
                    <button
                      type="button"
                      onClick={handleResetDefaultConfig}
                      className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Kembalikan ke Default Standar
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {draftZones.map((z, idx) => (
                      <div
                        key={z.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0E1420] grid grid-cols-1 sm:grid-cols-7 gap-2.5 items-end"
                      >
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-slate-400 mb-1">
                            Nama Zona, Status &amp; Tipe Wadah
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={z.zoneName}
                              onChange={(e) => {
                                const next = [...draftZones];
                                next[idx] = { ...z, zoneName: e.target.value };
                                setDraftZones(next);
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...draftZones];
                                next[idx] = { ...z, isActive: z.isActive === false ? true : false };
                                setDraftZones(next);
                              }}
                              className={`px-2 py-1.5 text-[10.5px] font-bold rounded-lg border shrink-0 cursor-pointer ${
                                z.isActive === false
                                  ? 'bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'
                                  : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              }`}
                              title="Klik untuk mengaktifkan atau menon-aktifkan zona ini"
                            >
                              {z.isActive === false ? 'Non-Aktif' : 'Aktif'}
                            </button>
                            <select
                              value={resolveZoneStorageType(z)}
                              onChange={(e) => {
                                const next = [...draftZones];
                                next[idx] = {
                                  ...z,
                                  storageType: e.target.value as StorageContainerType,
                                };
                                setDraftZones(next);
                              }}
                              className="w-28 px-2 py-1.5 text-[11px] font-semibold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                              title="Tipe wadah penyimpanan: Rak Bertingkat atau Koli / Box"
                            >
                              <option value="RACK">Rak</option>
                              <option value="KOLI_BOX">Koli/Box</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 mb-1">
                            Penempatan Gudang
                          </label>
                          <select
                            value={z.warehouseId || getDefaultWarehouseIdForZone(z)}
                            onChange={(e) => {
                              const next = [...draftZones];
                              next[idx] = { ...z, warehouseId: e.target.value };
                              setDraftZones(next);
                            }}
                            className="w-full px-2 py-1.5 text-xs font-semibold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          >
                            {draftBuildings.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.shortName}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 mb-1">
                            Kategori Produk
                          </label>
                          <input
                            type="text"
                            value={z.category}
                            onChange={(e) => {
                              const next = [...draftZones];
                              next[idx] = { ...z, category: e.target.value };
                              setDraftZones(next);
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                        {z.staticLocations && z.staticLocations.length > 0 ? (
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-bold text-slate-400 mb-1">
                              Daftar Lokasi Statis (Pisah Koma)
                            </label>
                            <input
                              type="text"
                              value={z.staticLocations.join(', ')}
                              onChange={(e) => {
                                const next = [...draftZones];
                                next[idx] = {
                                  ...z,
                                  staticLocations: e.target.value
                                    .split(',')
                                    .map((s) => s.trim().toUpperCase())
                                    .filter(Boolean),
                                };
                                setDraftZones(next);
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            />
                          </div>
                        ) : (
                          <>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                                Prefix &amp; No Awal
                              </label>
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={z.prefix}
                                  onChange={(e) => {
                                    const next = [...draftZones];
                                    next[idx] = { ...z, prefix: e.target.value.toUpperCase() };
                                    setDraftZones(next);
                                  }}
                                  className="w-12 px-2 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                                />
                                <NumberInput
                                  min={1}
                                  value={z.startNum}
                                  selectOnFocus
                                  onValueChange={(val) => {
                                    const next = [...draftZones];
                                    next[idx] = {
                                      ...z,
                                      startNum: Math.max(1, val),
                                    };
                                    setDraftZones(next);
                                  }}
                                  className="w-full px-2 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                                Sampai Nomor
                              </label>
                              <NumberInput
                                min={1}
                                emptyFallback={100}
                                value={z.endNum}
                                selectOnFocus
                                onValueChange={(val) => {
                                  const next = [...draftZones];
                                  next[idx] = {
                                    ...z,
                                    endNum: Math.max(z.startNum, val),
                                  };
                                  setDraftZones(next);
                                }}
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                              />
                            </div>
                          </>
                        )}
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1">
                            <label className="block text-[10px] font-bold text-slate-400 mb-1">
                              Kapasitas Max (Pcs)
                            </label>
                            <NumberInput
                              min={1}
                              value={z.defaultMaxCapacity}
                              selectOnFocus
                              onValueChange={(val) => {
                                const next = [...draftZones];
                                next[idx] = {
                                  ...z,
                                  defaultMaxCapacity: Math.max(1, val),
                                };
                                setDraftZones(next);
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-white dark:bg-[#131d31] border border-amber-400 rounded-lg text-slate-900 dark:text-white"
                            />
                          </div>
                          {draftZones.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraftZones((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg cursor-pointer mt-4"
                              title="Hapus zona ini"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {setupTab === 'RACK_UNITS' && (() => {
                const rackZones = draftZones.filter((z) => resolveZoneStorageType(z) === 'RACK');
                const selectedRackZone =
                  rackZones.find((z) => z.id === unitSetupZoneId) || rackZones[0];
                const zoneUnits = selectedRackZone
                  ? (() => {
                      const savedForZone = draftRackUnits
                        .filter((u) => u.zoneId === selectedRackZone.id)
                        .sort((a, b) => a.unitIndex - b.unitIndex);
                      return savedForZone.length > 0
                        ? savedForZone
                        : buildAutoRackUnitsForZone(selectedRackZone);
                    })()
                  : [];

                return (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Atur Susunan Tingkat Rak, Jumlah Sekat (3 / 4 Kolom), &amp; Lokasi Koli di Atas Rak
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
                        <div className="sm:col-span-2">
                          <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">
                            Pilih Zona Rak
                          </label>
                          <select
                            value={selectedRackZone?.id || ''}
                            onChange={(e) => syncUnitSetupFieldsForZone(e.target.value, draftZones)}
                            className="w-full px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          >
                            {rackZones.map((rz) => (
                              <option key={rz.id} value={rz.id}>
                                {rz.zoneName} ({rz.prefix}
                                {rz.startNum}–{rz.endNum})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">
                            Susun/Unit
                          </label>
                          <NumberInput
                            min={1}
                            max={8}
                            value={unitSetupLevels}
                            onValueChange={(v) => setUnitSetupLevels(Math.max(1, Math.min(8, v)))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">
                            Sekat Default
                          </label>
                          <select
                            value={unitSetupCols}
                            onChange={(e) => setUnitSetupCols(Number(e.target.value) === 3 ? 3 : 4)}
                            className="w-full px-2 py-1.5 text-xs font-bold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          >
                            <option value={4}>4 Sekat (4 Koli)</option>
                            <option value={3}>3 Sekat (3 Koli)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">
                            Prefix Koli Atas
                          </label>
                          <input
                            type="text"
                            value={unitSetupKoliPrefix}
                            onChange={(e) => setUnitSetupKoliPrefix(e.target.value.toUpperCase())}
                            placeholder="KF / R"
                            className="w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label className="block h-4 text-[11px] font-bold text-slate-500 mb-1">
                            Maks/Koli (Pcs)
                          </label>
                          <NumberInput
                            min={1}
                            value={unitSetupKoliCap}
                            onValueChange={(v) => setUnitSetupKoliCap(Math.max(1, v))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-slate-500">Urutan Susun:</span>
                          <button
                            type="button"
                            onClick={() =>
                              setUnitSetupOrder((prev) =>
                                prev === 'TOP_TO_BOTTOM' ? 'BOTTOM_TO_TOP' : 'TOP_TO_BOTTOM'
                              )
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131d31] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            {unitSetupOrder === 'TOP_TO_BOTTOM'
                              ? 'Atas → Bawah (A1 di atas)'
                              : 'Bawah → Atas (A1 di bawah)'}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleAutoGenerateZoneUnits}
                          className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Auto-Susun Unit &amp; Koli</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {zoneUnits.map((unit) => (
                        <div
                          key={unit.id}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1420] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black text-slate-900 dark:text-white">
                                {unit.label}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                Susun: {unit.tierLocations.join(' → ')}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={unit.columns}
                              onChange={(e) => {
                                const nextCols: 3 | 4 = Number(e.target.value) === 3 ? 3 : 4;
                                const baseList =
                                  draftRackUnits.some((u) => u.zoneId === unit.zoneId)
                                    ? draftRackUnits
                                    : [...draftRackUnits, ...zoneUnits];
                                const nextUnits = baseList.map((u) => {
                                  if (u.id !== unit.id) return u;
                                  const nextKoli = [...u.overheadKoliLocations];
                                  while (nextKoli.length < nextCols) {
                                    nextKoli.push(
                                      `${unitSetupKoliPrefix}${String(nextKoli.length + 1).padStart(3, '0')}`
                                    );
                                  }
                                  return {
                                    ...u,
                                    columns: nextCols,
                                    overheadKoliLocations: nextKoli.slice(0, nextCols),
                                  };
                                });
                                setDraftRackUnits(nextUnits);
                              }}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131d31] text-xs font-bold text-slate-800 dark:text-slate-200"
                            >
                              <option value={4}>4 Sekat</option>
                              <option value={3}>3 Sekat</option>
                            </select>

                            <input
                              type="text"
                              value={unit.overheadKoliLocations.join(', ')}
                              onChange={(e) => {
                                const parsed = e.target.value
                                  .split(',')
                                  .map((s) => s.trim().toUpperCase())
                                  .filter(Boolean)
                                  .slice(0, unit.columns);
                                const baseList =
                                  draftRackUnits.some((u) => u.zoneId === unit.zoneId)
                                    ? draftRackUnits
                                    : [...draftRackUnits, ...zoneUnits];
                                setDraftRackUnits(
                                  baseList.map((u) =>
                                    u.id === unit.id ? { ...u, overheadKoliLocations: parsed } : u
                                  )
                                );
                              }}
                              placeholder="KF001, KF002, KF003, KF004"
                              className="w-56 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 font-mono text-xs font-bold text-slate-900 dark:text-white"
                              title="Kode lokasi Koli di atas unit rak ini (pisahkan dengan koma)"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {setupTab === 'SINGLE_OVERRIDE' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Tambah / Ubah Kapasitas Spesifik Rak — mendukung 1 rak, Range (<span className="font-mono">A001-A010</span>), dan Multi (<span className="font-mono">A001, B005, C010</span>)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
                      <div className="sm:col-span-1">
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Kode / Range / Multi Rak
                        </label>
                        <input
                          type="text"
                          value={singleOverrideLoc}
                          onChange={(e) => setSingleOverrideLoc(e.target.value.toUpperCase())}
                          placeholder="A001-A010, B005"
                          className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Kapasitas Max (Pcs)
                        </label>
                        <NumberInput
                          min={1}
                          value={singleOverrideCap}
                          selectOnFocus
                          onValueChange={(val) => setSingleOverrideCap(Math.max(1, val))}
                          className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Kategori (Opsional)
                        </label>
                        <input
                          type="text"
                          value={singleOverrideCat}
                          onChange={(e) => setSingleOverrideCat(e.target.value)}
                          placeholder="Dress / Bottom / Top"
                          className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Area Gudang
                        </label>
                        <input
                          type="text"
                          value={singleOverrideArea}
                          onChange={(e) => setSingleOverrideArea(e.target.value)}
                          placeholder="Warehouse"
                          className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isSavingConfig || parsedSingleOverrideLocs.length === 0}
                        onClick={async () => {
                          await handleSaveBatchRackOverrides(
                            parsedSingleOverrideLocs,
                            singleOverrideCap,
                            singleOverrideCat,
                            singleOverrideArea
                          );
                          setSingleOverrideLoc('');
                        }}
                        className="px-4 py-1.5 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-lg cursor-pointer h-[32px] whitespace-nowrap"
                      >
                        {parsedSingleOverrideLocs.length > 1
                          ? `Simpan ${parsedSingleOverrideLocs.length} Rak`
                          : 'Simpan Rak'}
                      </button>
                    </div>

                    {parsedSingleOverrideLocs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="font-bold">
                          Target ({parsedSingleOverrideLocs.length} rak):
                        </span>
                        {parsedSingleOverrideLocs.slice(0, 12).map((loc) => (
                          <span
                            key={loc}
                            className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-[10px]"
                          >
                            {loc}
                          </span>
                        ))}
                        {parsedSingleOverrideLocs.length > 12 && (
                          <span className="text-[10px] font-mono text-slate-400">
                            +{parsedSingleOverrideLocs.length - 12} rak lainnya (s/d{' '}
                            {parsedSingleOverrideLocs[parsedSingleOverrideLocs.length - 1]})
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* List of existing overrides */}
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      Daftar Rak dengan Kapasitas Khusus ({Object.keys(config.overrides).length})
                    </div>
                    {Object.keys(config.overrides).length === 0 ? (
                      <div className="p-4 text-xs text-slate-400 border border-slate-200 dark:border-slate-800 rounded-xl">
                        Belum ada rak yang di-override secara individual. Semua rak mengikuti kapasitas zona masing-masing.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Object.values(config.overrides).map((ov) => (
                          <div
                            key={ov.lokasi}
                            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-mono font-black text-slate-900 dark:text-white">
                                {ov.lokasi}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                Max: {ov.maxCapacity} pcs
                                {ov.category ? ` · ${ov.category}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                const nextOv = { ...config.overrides };
                                delete nextOv[ov.lokasi];
                                const saved = await persistRackCapacityConfig(
                                  { ...config, overrides: nextOv },
                                  session?.name || session?.username || 'Admin'
                                );
                                setConfig(saved);
                              }}
                              className="p-1 text-rose-500 hover:text-rose-600 cursor-pointer"
                              title="Hapus override rak ini"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {setupTab === 'ADD_ZONE' && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Tambah Prefix &amp; Rentang Lokasi Rak Baru
                    </div>
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 self-start">
                      <button
                        type="button"
                        onClick={() => setNewZoneMode('RANGE')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          newZoneMode === 'RANGE'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                        }`}
                      >
                        Rentang Nomor (mis. G001–G100)
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewZoneMode('STATIC')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          newZoneMode === 'STATIC'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                        }`}
                      >
                        Lokasi Statis (mis. OFFICE)
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        Penempatan Gudang / Ruko
                      </label>
                      <select
                        value={newZoneWarehouseId}
                        onChange={(e) => setNewZoneWarehouseId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        {draftBuildings.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        Nama Area Gudang
                      </label>
                      <input
                        type="text"
                        value={newZoneArea}
                        onChange={(e) => setNewZoneArea(e.target.value)}
                        placeholder="Contoh: Warehouse / Blok F / Koli"
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        Nama Label Zona
                      </label>
                      <input
                        type="text"
                        value={newZoneName}
                        onChange={(e) => setNewZoneName(e.target.value)}
                        placeholder="Contoh: Rak WH New (G001 - G100)"
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        Kategori Produk
                      </label>
                      <input
                        type="text"
                        value={newZoneCat}
                        onChange={(e) => setNewZoneCat(e.target.value)}
                        placeholder="Contoh: Outerwear / Hijab / Gamis"
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    {newZoneMode === 'STATIC' ? (
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Daftar Lokasi Statis (Pisahkan dengan koma)
                        </label>
                        <input
                          type="text"
                          value={newZoneStaticText}
                          onChange={(e) => setNewZoneStaticText(e.target.value.toUpperCase())}
                          placeholder="Contoh: STUDIO2, OFFICE, SHOWROOM"
                          className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">
                            Prefix Kode Rak (Huruf / Kode)
                          </label>
                          <input
                            type="text"
                            value={newZonePrefix}
                            onChange={(e) => setNewZonePrefix(e.target.value.toUpperCase())}
                            placeholder="Contoh: G, H, W2"
                            className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                              No Awal
                            </label>
                            <NumberInput
                              min={1}
                              value={newZoneStart}
                              selectOnFocus
                              onValueChange={(val) => setNewZoneStart(Math.max(1, val))}
                              className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                              No Akhir
                            </label>
                            <NumberInput
                              min={1}
                              emptyFallback={50}
                              value={newZoneEnd}
                              selectOnFocus
                              onValueChange={(val) => setNewZoneEnd(Math.max(1, val))}
                              className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                              Digit (001)
                            </label>
                            <NumberInput
                              min={0}
                              max={4}
                              value={newZonePad}
                              selectOnFocus
                              onValueChange={(val) => setNewZonePad(val)}
                              className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                      </>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Kapasitas Default (Pcs)
                        </label>
                        <NumberInput
                          min={1}
                          emptyFallback={25}
                          value={newZoneCap}
                          selectOnFocus
                          onValueChange={(val) => setNewZoneCap(Math.max(1, val))}
                          className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Warna Identitas
                        </label>
                        <select
                          value={newZoneColor}
                          onChange={(e) => setNewZoneColor(e.target.value as RackZoneColor)}
                          className="w-full px-2.5 py-2 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        >
                          <option value="rose">Merah Muda (Rose)</option>
                          <option value="blue">Biru (Blue)</option>
                          <option value="emerald">Hijau (Emerald)</option>
                          <option value="amber">Kuning (Amber)</option>
                          <option value="purple">Ungu (Purple)</option>
                          <option value="cyan">Biru Muda (Cyan)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSavingConfig}
                      onClick={handleAddCustomZone}
                      className="px-4 py-2 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isSavingConfig ? 'Menyimpan...' : 'Tambahkan Zona Lokasi Baru'}</span>
                    </button>
                  </div>
                </div>
              )}

              {setupTab === 'BUILDINGS' && (
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={handleSaveBuildingsConfig}
                  className="px-5 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan Daftar Gedung & Ruko'}</span>
                </button>
              )}
              {setupTab === 'BUFFER_RULES' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        Setup Buffer Picking &amp; Aturan Evakuasi Gudang (Tersimpan di Database)
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Atur ambang batas stok minimum, buffer wajib tinggal untuk picker di rak A–E, dan persentase yang disimpan ke Koli (R, V, Z).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEvacRule(DEFAULT_ABCD_TO_KOLI_RULE)}
                      className="text-xs font-bold text-rose-600 hover:underline cursor-pointer shrink-0"
                    >
                      Kembalikan ke Default Standar
                    </button>
                  </div>

                  {/* Section A: Evakuasi A–E -> Koli */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2">
                      <Archive className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        A. Aturan Evakuasi / Penyimpanan ke Koli (A–E ➔ Koli)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* 1. Min Stock Threshold */}
                      <div className="p-3 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          1. Minimal Stok di Rak A–E (Syarat Evaluasi)
                        </label>
                        <div className="flex items-center gap-2">
                          <NumberInput
                            min={5}
                            max={200}
                            step={5}
                            emptyFallback={25}
                            value={evacRule.minStockThreshold}
                            selectOnFocus
                            onValueChange={(val) =>
                              setEvacRule((prev) => ({
                                ...prev,
                                minStockThreshold: Math.max(5, val),
                              }))
                            }
                            className="w-24 px-2.5 py-1.5 text-xs font-bold font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                          <span className="text-xs text-slate-500 font-bold">pcs</span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Hanya SKU dengan stok &ge; {evacRule.minStockThreshold} pcs di rak A–E yang dievaluasi. SKU dengan kuantitas kecil (stok normal harian) dilewati.
                        </p>
                      </div>

                      {/* 2. Mandatory Picking Buffer */}
                      <div className="p-3 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          2. Sisa Wajib Tinggal di Rak A–E (Buffer Picker)
                        </label>
                        <div className="flex items-center gap-2">
                          <NumberInput
                            min={1}
                            max={50}
                            step={1}
                            emptyFallback={10}
                            value={evacRule.mandatoryPickingBuffer}
                            selectOnFocus
                            onValueChange={(val) =>
                              setEvacRule((prev) => ({
                                ...prev,
                                mandatoryPickingBuffer: Math.max(1, val),
                              }))
                            }
                            className="w-24 px-2.5 py-1.5 text-xs font-bold font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                          <span className="text-xs text-slate-500 font-bold">pcs</span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Kuantitas minimal yang <strong>WAJIB tertinggal</strong> di rak A–E agar picker tidak perlu jalan jauh ke koli saat ada order harian.
                        </p>
                      </div>

                      {/* 3. Evacuate Percentage */}
                      <div className="p-3 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          3. Persentase Dipindahkan ke Koli
                        </label>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          {[40, 50, 60, 70, 80].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                setEvacRule((prev) => ({
                                  ...prev,
                                  evacuatePercent: pct,
                                }))
                              }
                              className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                                evacRule.evacuatePercent === pct
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Persentase dari kelebihan kuantitas yang dialihkan ke rak Koli ({evacRule.evacuatePercent}%).
                        </p>
                      </div>
                    </div>

                    {/* Live Simulation Explanation */}
                    <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
                      💡 <strong>Prinsip Simulasi:</strong> Jika ada SKU berisi <strong>30 pcs</strong> di rak A001 ➔ sistem akan menyisakan <strong>{Math.max(evacRule.mandatoryPickingBuffer, Math.round(30 * (1 - evacRule.evacuatePercent / 100)))} pcs</strong> di rak A001 untuk picking harian, dan memindahkan <strong>{30 - Math.max(evacRule.mandatoryPickingBuffer, Math.round(30 * (1 - evacRule.evacuatePercent / 100)))} pcs ({Math.round(((30 - Math.max(evacRule.mandatoryPickingBuffer, Math.round(30 * (1 - evacRule.evacuatePercent / 100)))) / 30) * 100)}%)</strong> ke Koli R/V/Z.
                    </div>
                  </div>

                  {/* Section B: Refill Koli -> A–E */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2">
                      <Boxes className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        B. Aturan Suplai / Refill dari Koli ke Rak A–E (Koli ➔ A–E)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Ambang Batas Trigger Refill */}
                      <div className="p-3 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          Ambang Batas Trigger Refill (Sisa di Rak A–E)
                        </label>
                        <div className="flex items-center gap-2">
                          <NumberInput
                            min={0}
                            max={15}
                            value={config.refillTriggerThreshold ?? 3}
                            selectOnFocus
                            onValueChange={(val) => {
                              setConfig((prev) => ({ ...prev, refillTriggerThreshold: Math.max(0, val) }));
                            }}
                            className="w-20 px-2 py-1 text-xs font-bold font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                          />
                          <span className="text-xs text-slate-500 font-bold">pcs</span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Refill dari koli disiapkan jika total stok SKU di Rak A–E &le; batas ini (default 3 pcs). <strong>Tidak perlu menunggu rak 0 pcs</strong> untuk melakukan refill.
                        </p>
                      </div>

                      {/* Batas Maksimal Refill Per SKU */}
                      <div className="p-3 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          Batas Maksimal Refill Per SKU ke Rak A–E
                        </label>
                        <div className="flex items-center gap-2">
                          <NumberInput
                            min={3}
                            max={40}
                            emptyFallback={12}
                            value={config.refillMaxPerSkuAbcd ?? 12}
                            selectOnFocus
                            onValueChange={(val) => {
                              setConfig((prev) => ({ ...prev, refillMaxPerSkuAbcd: Math.max(3, val) }));
                            }}
                            className="w-20 px-2 py-1 text-xs font-bold font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                          />
                          <span className="text-xs text-slate-500 font-bold">pcs/SKU</span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Mencegah 1 SKU memonopoli 100% ruang rak jika di Koli ada puluhan pcs. Refill barang A prioritaskan ke rak aslinya jika muat, atau ke rak lain yang tersedia.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Section C: Plafon Kapasitas Aman Rak Tujuan */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        C. Plafon Kapasitas Aman Rak Tujuan (Anti-Sesak / Anti-Overload)
                      </span>
                    </div>

                    <div className="p-3 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Persentase Maksimal Rak Tujuan Saat Menerima Pindahan / Refill
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 max-w-xl">
                          Rekomendasi relokasi overload atau refill <strong>tidak akan pernah memadatkan rak tujuan hingga 100% penuh</strong>. Rak tujuan selalu disisakan ruang longgar (default 75%) agar operator dapat memasukkan dan mengambil pakaian dengan mudah.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {[65, 70, 75, 80, 85].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, safeOccupancyCapPercent: pct }))
                            }
                            className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                              (config.safeOccupancyCapPercent ?? 75) === pct
                                ? 'bg-amber-500 text-black shadow-xs font-black'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Section D: Konsolidasi SKU Terpencar */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        D. Aturan Penyatuan SKU Terpencar (Konsolidasi Antar Rak)
                      </span>
                    </div>

                    <div className="p-3 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Batas Toleransi Jarak Rak untuk Penyatuan SKU
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 max-w-xl">
                          Jika barang A ada di rak A001 (7 pcs) dan A002 (2 pcs), jarak &le; {config.consolidationDistanceThreshold ?? 3} rak (<strong>dibiarkan karena berdekatan</strong>). Jika barang A ada di A001 dan A016, jarak 15 rak (&gt; {config.consolidationDistanceThreshold ?? 3}) maka sistem merekomendasikan disatukan ke satu tempat.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono font-bold text-slate-500">Maks Jarak:</span>
                        <NumberInput
                          min={1}
                          max={10}
                          emptyFallback={3}
                          value={config.consolidationDistanceThreshold ?? 3}
                          selectOnFocus
                          onValueChange={(val) => {
                            setConfig((prev) => ({ ...prev, consolidationDistanceThreshold: Math.max(1, val) }));
                          }}
                          className="w-16 px-2 py-1 text-xs font-bold font-mono bg-slate-50 dark:bg-[#0E1420] border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                        />
                        <span className="text-xs text-slate-500 font-bold">rak</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {setupTab === 'BUILDINGS' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        Daftar Gedung / Ruko &amp; Penempatan Prefix ({draftBuildings.length} Gedung ·{' '}
                        {draftBuildings.reduce((sum, b) => sum + (Number(b.rukoCount) || 1), 0)} Ruko)
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Atur nama gedung, jumlah ruko, skala lebar denah (1× = 4m / 2× = 8m), label tiap lantai, serta tambah ruko baru. Penempatan prefix diatur di Tab 1 (Setup Zona &amp; Prefix).
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {draftBuildings.map((b, bIdx) => {
                      const assignedZones = draftZones.filter(
                        (z) => (z.warehouseId || getDefaultWarehouseIdForZone(z)) === b.id
                      );
                      return (
                        <div
                          key={b.id}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1420] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Building2 className="w-4 h-4 text-indigo-500 shrink-0" />
                              <span className="text-xs font-black text-slate-900 dark:text-white">
                                {b.name}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                {b.rukoCount} ruko · {b.floorsCount} lt · lebar {b.widthMultiplier * 4}m
                              </span>
                            </div>
                            {b.id !== 'gudang_1' && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    !window.confirm(
                                      `Hapus gedung "${b.shortName}"? Zona yang tertaut akan dipindahkan ke Gudang 1.`
                                    )
                                  ) {
                                    return;
                                  }
                                  setDraftBuildings((prev) => prev.filter((item) => item.id !== b.id));
                                  setDraftZones((prev) =>
                                    prev.map((z) =>
                                      (z.warehouseId || getDefaultWarehouseIdForZone(z)) === b.id
                                        ? { ...z, warehouseId: 'gudang_1' }
                                        : z
                                    )
                                  );
                                }}
                                className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg cursor-pointer"
                                title="Hapus gedung ini"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                                Nama Lengkap Gedung
                              </label>
                              <input
                                type="text"
                                value={b.name}
                                onChange={(e) => {
                                  const next = [...draftBuildings];
                                  next[bIdx] = { ...b, name: e.target.value };
                                  setDraftBuildings(next);
                                }}
                                className="w-full px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                                Nama Singkat Tab
                              </label>
                              <input
                                type="text"
                                value={b.shortName}
                                onChange={(e) => {
                                  const next = [...draftBuildings];
                                  next[bIdx] = { ...b, shortName: e.target.value };
                                  setDraftBuildings(next);
                                }}
                                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                                  Jml Ruko
                                </label>
                                <NumberInput
                                  min={1}
                                  max={10}
                                  value={b.rukoCount}
                                  onValueChange={(val) => {
                                    const next = [...draftBuildings];
                                    next[bIdx] = { ...b, rukoCount: Math.max(1, val) };
                                    setDraftBuildings(next);
                                  }}
                                  className="w-full px-2 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                                  Skala Lebar
                                </label>
                                <select
                                  value={b.widthMultiplier}
                                  onChange={(e) => {
                                    const next = [...draftBuildings];
                                    next[bIdx] = {
                                      ...b,
                                      widthMultiplier: Number(e.target.value) >= 2 ? 2 : 1,
                                    };
                                    setDraftBuildings(next);
                                  }}
                                  className="w-full px-1.5 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                                >
                                  <option value={1}>1× Ruko (4m)</option>
                                  <option value={2}>2× Ruko (8m)</option>
                                </select>
                              </div>
                            </div>
                          </div>

                          {/* Label Tiap Lantai */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {b.floorLabels.map((flLabel, flIdx) => (
                              <div key={flIdx}>
                                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                                  Label Lantai {flIdx + 1}
                                </label>
                                <input
                                  type="text"
                                  value={flLabel}
                                  onChange={(e) => {
                                    const next = [...draftBuildings];
                                    const updatedLabels = [...b.floorLabels];
                                    updatedLabels[flIdx] = e.target.value;
                                    next[bIdx] = { ...b, floorLabels: updatedLabels };
                                    setDraftBuildings(next);
                                  }}
                                  className="w-full px-2.5 py-1 text-[11px] bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                                />
                              </div>
                            ))}
                          </div>

                          {/* Assigned Prefixes Preview */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                            <span className="font-bold text-slate-500">Prefix Terpasang:</span>
                            {assignedZones.length === 0 ? (
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                Belum ada prefix — atur di Tab 1 (Setup Zona &amp; Prefix) atau Tab 3 (Tambah Prefix Baru).
                              </span>
                            ) : (
                              assignedZones.map((az) => (
                                <span
                                  key={az.id}
                                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-[10px] text-slate-700 dark:text-slate-200"
                                >
                                  {az.staticLocations?.length
                                    ? az.staticLocations.join(', ')
                                    : `${az.prefix} (${az.startNum}–${az.endNum})`}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Form Tambah Ruko / Gedung Baru */}
                  <div className="p-4 rounded-xl border border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
                    <div className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                      + Tambah Gedung / Ruko Baru
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Nama Gedung / Ruko
                        </label>
                        <input
                          type="text"
                          value={newBldName}
                          onChange={(e) => setNewBldName(e.target.value)}
                          placeholder="Contoh: Gudang 4 — Ruko Retur"
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Nama Singkat
                        </label>
                        <input
                          type="text"
                          value={newBldShortName}
                          onChange={(e) => setNewBldShortName(e.target.value)}
                          placeholder="Gudang 4"
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            Ruko
                          </label>
                          <NumberInput
                            min={1}
                            max={10}
                            value={newBldRukoCount}
                            onValueChange={(v) => setNewBldRukoCount(Math.max(1, v))}
                            className="w-full px-2 py-1.5 text-xs font-mono bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">
                            Lebar
                          </label>
                          <select
                            value={newBldWidthMult}
                            onChange={(e) => setNewBldWidthMult(Number(e.target.value) >= 2 ? 2 : 1)}
                            className="w-full px-1.5 py-1.5 text-xs bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          >
                            <option value={1}>1× (4m)</option>
                            <option value={2}>2× (8m)</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSavingConfig}
                        onClick={handleAddBuilding}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white flex items-center justify-center gap-1 cursor-pointer h-[32px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isSavingConfig ? 'Menyimpan...' : 'Tambah Ruko'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            {(() => {
              const hasUnsavedZoneChanges =
                setupTab === 'ZONES' && JSON.stringify(draftZones) !== JSON.stringify(config.zones);
              return (
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-[#0E1420]">
              <div className="text-[11px] font-semibold">
                {hasUnsavedZoneChanges ? (
                  <span className="text-amber-600 dark:text-amber-400">
                    Perubahan penempatan/kapasitas belum disimpan
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setIsSetupModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Tutup
              </button>
              {setupTab === 'ZONES' && (
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={handleSaveBulkZones}
                  className={`px-5 py-2 text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
                    hasUnsavedZoneChanges
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                      : 'bg-slate-900 dark:bg-amber-500 text-white dark:text-black hover:opacity-90'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan Semua Perubahan Zona'}</span>
                </button>
              )}
              {setupTab === 'RACK_UNITS' && (
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={handleSaveRackUnitsConfig}
                  className="px-5 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan Susunan Rak & Koli'}</span>
                </button>
              )}
              {setupTab === 'BUILDINGS' && (
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={handleSaveBuildingsConfig}
                  className="px-5 py-2 text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan Daftar Gedung & Ruko'}</span>
                </button>
              )}
              {setupTab === 'BUFFER_RULES' && (
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={() => handleSaveEvacuationRule(evacRule)}
                  className="px-5 py-2 text-xs font-extrabold bg-blue-600 hover:bg-blue-500 text-white rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan Pengaturan Buffer ke Database'}</span>
                </button>
              )}
              </div>
            </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ============================================================================
          8. A4 SURAT JALAN (FORM TUGAS PICKER) PREVIEW & PRINT MODAL
          ============================================================================ */}
      {isSjPrintModalOpen && simulationMoves.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-[#0E1420]">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Printer className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span>
                    Pratinjau Surat Jalan / Form Tugas Picker (A4) — {sjDocumentNumber}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Dokumen kerja fisik untuk Picker melakukan pengambilan dari Rak Koli / Rak Asal dan penempatan terkonsolidasi ke Rak Tujuan.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySimulationTask}
                  className="px-3 py-1.5 text-xs font-extrabold bg-purple-600 hover:bg-purple-500 text-white rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedSimText ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{copiedSimText ? 'Tersalin!' : 'Salin Format WA'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleTriggerA4Print}
                  className="px-4 py-1.5 text-xs font-extrabold bg-slate-900 dark:bg-amber-500 text-white dark:text-black rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Sekarang (A4)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSjPrintModalOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* A4 Sheet Preview Content */}
            <div className="p-6 overflow-y-auto bg-slate-100 dark:bg-[#0A0F18] flex-1">
              <div className="bg-white text-slate-900 rounded-xl shadow-md border border-slate-300 p-6 max-w-3xl mx-auto space-y-4">
                {/* Sheet Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
                  <div>
                    <div className="text-base font-black tracking-tight text-slate-900">
                      SURAT JALAN / FORM TUGAS PICKER (REFILL &amp; RELOKASI RAK)
                    </div>
                    <div className="text-xs text-slate-600">
                      Konsolidasi Putaway Rak Koli (R, V, Z) &amp; Rak Utama Picking (A–E)
                    </div>
                  </div>
                  <div className="text-xs font-mono sm:text-right space-y-0.5 text-slate-700">
                    <div>
                      <strong>No. Dokumen:</strong> {sjDocumentNumber}
                    </div>
                    <div>
                      <strong>Tanggal:</strong>{' '}
                      {new Date().toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </div>
                    <div>
                      <strong>Dibuat Oleh:</strong>{' '}
                      {session?.name || session?.username || 'Admin Gudang'}
                    </div>
                  </div>
                </div>

                {/* Summary Strip */}
                <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">
                      Total Produk &amp; Baris
                    </div>
                    <div className="text-sm font-black font-mono text-slate-900 mt-0.5">
                      {recommendationSummary.uniqueSkus} SKU ({recommendationSummary.totalMoves}{' '}
                      baris)
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">
                      Total Kuantitas Pindah
                    </div>
                    <div className="text-sm font-black font-mono text-slate-900 mt-0.5">
                      {recommendationSummary.totalPcs} Pcs
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 uppercase">
                      Konsolidasi Titik Rak
                    </div>
                    <div className="text-sm font-black font-mono text-emerald-700 mt-0.5">
                      {recommendationSummary.uniqueFromRacks} Rak Asal ➔{' '}
                      {recommendationSummary.uniqueToRacks} Rak Tujuan
                    </div>
                  </div>
                </div>

                {/* Grouped Route Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs border border-slate-300">
                    <thead>
                      <tr className="bg-slate-900 text-white text-[10px] uppercase font-extrabold">
                        <th className="py-2 px-2.5 border border-slate-700 text-center w-9">No</th>
                        <th className="py-2 px-2.5 border border-slate-700 text-center w-20">
                          Rak Asal
                        </th>
                        <th className="py-2 px-2.5 border border-slate-700 text-center w-20">
                          Rak Tujuan
                        </th>
                        <th className="py-2 px-2.5 border border-slate-700 w-32">Kode SKU</th>
                        <th className="py-2 px-2.5 border border-slate-700">Nama Produk</th>
                        <th className="py-2 px-2.5 border border-slate-700 text-center w-14">
                          Size
                        </th>
                        <th className="py-2 px-2.5 border border-slate-700 text-right w-20">
                          Qty Pindah
                        </th>
                        <th className="py-2 px-2.5 border border-slate-700 text-center w-32">
                          Ceklis Scan Fisik
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupedRecommendationRoutes.map((route, rIdx) => (
                        <React.Fragment key={route.routeKey}>
                          <tr className="bg-slate-100 font-extrabold text-slate-900 text-[11px]">
                            <td colSpan={8} className="py-1.5 px-3 border border-slate-300">
                              RUTE #{rIdx + 1}: DARI RAK ASAL [{route.fromLokasi}] ➔ KE RAK TUJUAN [
                              {route.toLokasi}] ({route.items.length} SKU / {route.totalPcs} pcs)
                            </td>
                          </tr>
                          {route.items.map((m, idx) => (
                            <tr key={m.id} className="border-b border-slate-200">
                              <td className="py-2 px-2.5 border border-slate-200 text-center font-mono">
                                {idx + 1}
                              </td>
                              <td className="py-2 px-2.5 border border-slate-200 text-center font-mono font-black text-slate-900">
                                {m.fromLokasi}
                              </td>
                              <td className="py-2 px-2.5 border border-slate-200 text-center font-mono font-black text-purple-700">
                                {m.toLokasi}
                              </td>
                              <td className="py-2 px-2.5 border border-slate-200 font-mono font-bold text-slate-800">
                                {m.sku}
                              </td>
                              <td className="py-2 px-2.5 border border-slate-200 font-semibold text-slate-900">
                                {m.nama_produk}
                              </td>
                              <td className="py-2 px-2.5 border border-slate-200 text-center font-mono font-bold">
                                {m.size || 'ALL'}
                              </td>
                              <td className="py-2 px-2.5 border border-slate-200 text-right font-mono font-black text-slate-900">
                                {m.qty} pcs
                              </td>
                              <td className="py-2 px-2.5 border border-slate-200 text-center text-[10px] font-mono text-slate-600">
                                [ &nbsp; ] #OUT &nbsp; [ &nbsp; ] #IN
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* SOP Note & Signatures */}
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                  <strong>SOP Eksekusi Picker Gudang:</strong> Lakukan scan <strong>#OUT</strong>{' '}
                  pada Rak Asal saat mengambil fisik barang, kemudian tempatkan sesuai Rak Tujuan
                  yang telah dikonsolidasi dan lakukan scan <strong>#IN</strong> pada Rak Tujuan.
                </div>

                <div className="grid grid-cols-3 gap-4 pt-6 text-center text-xs text-slate-700">
                  <div>
                    <div>Ditugaskan Oleh (Admin)</div>
                    <div className="mt-12 border-t border-slate-400 pt-1 font-bold text-slate-900">
                      {session?.name || session?.username || 'Admin Gudang'}
                    </div>
                  </div>
                  <div>
                    <div>Dikerjakan Oleh (Picker)</div>
                    <div className="mt-12 border-t border-slate-400 pt-1 font-bold text-slate-500">
                      ( .................................... )
                    </div>
                  </div>
                  <div>
                    <div>Diverifikasi Oleh (SPV / QC)</div>
                    <div className="mt-12 border-t border-slate-400 pt-1 font-bold text-slate-500">
                      ( .................................... )
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ============================================================================
          9. MODAL RELOKASI / PINDAH LOKASI RAK
          ============================================================================ */}
      {isRelocationModalOpen && (
        <LocationRelocationModal
          isOpen={isRelocationModalOpen}
          onClose={() => setIsRelocationModalOpen(false)}
          session={session}
          stockRows={stockRows}
          productCatalog={productCatalog}
          rackSlots={allSlots}
          initialFromLocation={relocationInitialFromLoc}
          initialFromLocations={relocationInitialFromLocations}
          onNotify={onNotify}
          onSuccess={() => {
            setSelectedMultiLocs(new Set());
            setLastMultiClickedLoc(null);
            setIsMultiSelectMode(false);
            if (onRelocationSuccess) {
              onRelocationSuccess();
            } else {
              onRefreshStock?.();
            }
          }}
        />
      )}

      {/* ============================================================================
          10. MODAL FORM PANGGIL, PRATINJAU & WORKSPACE TUGAS PUTAWAY
          ============================================================================ */}
      {isPutawayCreateOpen && (
        <PutawayCreateModal
          isOpen={true}
          allSlots={allSlots}
          activeTasks={activePutawayTasks}
          onClose={() => setIsPutawayCreateOpen(false)}
          onProceedToPreview={(sourceLocations) => {
            setPreviewPutawaySources(sourceLocations);
          }}
        />
      )}

      {previewPutawaySources && previewPutawaySources.length > 0 && (
        <PutawayPreviewModal
          isOpen={true}
          sourceLocations={previewPutawaySources}
          allSlots={allSlots}
          config={config}
          activeTasks={activePutawayTasks}
          catalogMap={catalogMap}
          velocityMap={velocityMap}
          slowMovingWindowDays={slowMovingWindowDays}
          onChangeSlowMovingDays={handleChangeSlowMovingDays}
          currentUser={currentOperatorName}
          onClose={() => setPreviewPutawaySources(null)}
          onTaskStarted={(created) => {
            setPreviewPutawaySources(null);
            setSelectedMultiLocs(new Set());
            setLastMultiClickedLoc(null);
            setIsMultiSelectMode(false);
            loadPutawayTasks(true);
            setActivePutawayTask(created);
          }}
          onNotify={onNotify}
        />
      )}

      {replenishTargetLocations && replenishTargetLocations.length > 0 && (
        <TargetedReplenishModal
          isOpen={true}
          targetLocations={replenishTargetLocations}
          allSlots={allSlots}
          config={config}
          activeTasks={activePutawayTasks}
          simulationMoves={simulationMoves}
          reservedSourceQtyMap={reservedSourceQtyMap}
          reservedDestQtyMap={reservedDestQtyMap}
          catalogMap={catalogMap}
          overheadKoliByTargetRack={overheadKoliByTargetRack}
          velocityMap={velocityMap}
          slowMovingWindowDays={slowMovingWindowDays}
          onChangeSlowMovingDays={handleChangeSlowMovingDays}
          currentUser={currentOperatorName}
          canUsePutaway={canUsePutaway}
          onClose={() => setReplenishTargetLocations(null)}
          onApplyToSimulationMoves={(moves) => {
            const totalPcs = moves.reduce((acc, m) => acc + m.qty, 0);
            const targetCnt = new Set(moves.map((m) => m.toLokasi)).size;
            setSimulationMoves((prev) => [...prev, ...moves]);
            setIsSimPanelOpen(true);
            setReplenishTargetLocations(null);
            setSelectedMultiLocs(new Set());
            setLastMultiClickedLoc(null);
            setIsMultiSelectMode(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            onNotify?.(
              `Berhasil menambahkan ${moves.length} baris replenish (${totalPcs} pcs) untuk ${targetCnt} rak ke daftar tugas picker.`,
              'success'
            );
          }}
          onPutawayTaskCreated={(created) => {
            setReplenishTargetLocations(null);
            setSelectedMultiLocs(new Set());
            setLastMultiClickedLoc(null);
            setIsMultiSelectMode(false);
            loadPutawayTasks(true);
            setActivePutawayTask(created);
          }}
          onNotify={onNotify}
        />
      )}

      {interWhModalDirection && (
        <InterWarehouseReplenishModal
          isOpen={true}
          initialDirection={interWhModalDirection}
          allSlots={allSlots}
          config={config}
          catalogMap={catalogMap}
          simulationMoves={simulationMoves}
          reservedSourceQtyMap={reservedSourceQtyMap}
          reservedDestQtyMap={reservedDestQtyMap}
          overheadKoliByTargetRack={overheadKoliByTargetRack}
          velocityMap={velocityMap}
          slowMovingWindowDays={slowMovingWindowDays}
          onChangeSlowMovingDays={handleChangeSlowMovingDays}
          currentUser={currentOperatorName}
          onClose={() => setInterWhModalDirection(null)}
          onNotify={onNotify}
        />
      )}

      {activePutawayTask && (
        <PutawayWorkspaceModal
          task={activePutawayTask}
          allSlots={allSlots}
          currentUser={currentOperatorName}
          isAdmin={userIsSuperadmin}
          productCatalog={productCatalog}
          onMinimize={() => {
            setActivePutawaySessionMinimized(true);
            setActivePutawayTask(null);
          }}
          onCloseWorkspace={() => {
            setActivePutawayTask(null);
            loadPutawayTasks(true);
          }}
          onTaskCompleted={() => {
            setActivePutawayTask(null);
            loadPutawayTasks(true);
            if (onRelocationSuccess) {
              onRelocationSuccess();
            } else {
              onRefreshStock?.();
            }
          }}
          onTaskCancelled={() => {
            setActivePutawayTask(null);
            loadPutawayTasks(true);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
