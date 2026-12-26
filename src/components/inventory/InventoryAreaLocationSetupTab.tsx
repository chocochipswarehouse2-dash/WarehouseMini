import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Edit3,
  GitCompare,
  Layers,
  ListOrdered,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import type { ProductItem, StockRealtimeItem, UserSession } from '../../types';
import {
  DEFAULT_CUSTOM_AREAS,
  DEFAULT_DEALPOS_COMPARISON_GROUPS,
  DEFAULT_PICKING_CHANNEL_PRIORITY_ORDER,
  fetchRackCapacityConfig,
  getDefaultPickingStrategies,
  getDefaultRackCapacityConfig,
  loadLocalRackCapacityConfig,
  normalizeAndMigrateRackConfig,
  persistRackCapacityConfig,
  previewLocalRackCapacityConfig,
  resolveZoneStorageType,
  resolveZoneStorageRole,
  resolveZoneIsMainRack,
  parseInactiveLocationsSet,
  expandZoneLocations,
  getSuggestedOverheadKoliPrefix,
  type CustomAreaDefinition,
  type DealposComparisonGroup,
  type PickingChannelId,
  type PickingChannelStrategy,
  type PickingPriorityLevel,
  type PickingRackSortOrder,
  type RackCapacityConfig,
  type RackLocationOverride,
  type RackZoneColor,
  type RackZoneRule,
  type StorageContainerType,
  type StorageRoleTag,
  type SlowMovingWindowDays,
} from '../../services/rackCapacityService';
import { SLOW_MOVING_WINDOW_OPTIONS, normalizeSlowMovingWindowDays } from '../../services/skuVelocityService';
import { getAreaFromLokasi } from '../../services/supabase';
import {
  buildCatalogBases,
  composeAreaRows,
  discoverAvailableDealposChannels,
  groupRowsBySku,
} from './inventoryModel';
import { MobileExpandingTabs, type ExpandingTabItem } from '../common/MobileExpandingTabs';

interface InventoryAreaLocationSetupTabProps {
  session?: UserSession | null;
  productCatalog: ProductItem[];
  stockRows: StockRealtimeItem[];
  onNotify?: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onConfigSaved?: (cfg: RackCapacityConfig) => void;
  onJumpToCapacity?: () => void;
}

type SetupSubTab = 'areas' | 'zones' | 'overrides' | 'dealpos' | 'picking';

const COLOR_OPTIONS: Array<{ value: RackZoneColor; label: string; dot: string; badge: string }> = [
  {
    value: 'blue',
    label: 'Biru',
    dot: 'bg-blue-500',
    badge: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  },
  {
    value: 'amber',
    label: 'Kuning',
    dot: 'bg-amber-500',
    badge: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  {
    value: 'purple',
    label: 'Ungu',
    dot: 'bg-purple-500',
    badge: 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  },
  {
    value: 'emerald',
    label: 'Hijau',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  {
    value: 'cyan',
    label: 'Biru Muda',
    dot: 'bg-sky-500',
    badge: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  {
    value: 'rose',
    label: 'Merah',
    dot: 'bg-rose-500',
    badge: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
  {
    value: 'slate',
    label: 'Abu-abu',
    dot: 'bg-slate-500',
    badge: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
];

const PICKING_PRIORITY_OPTIONS: Array<{ value: PickingPriorityLevel; label: string; shortLabel: string }> = [
  { value: 1, label: 'P1 — Utama (Dipick Pertama)', shortLabel: 'P1 Utama' },
  { value: 2, label: 'P2 — Cadangan / Kolian', shortLabel: 'P2 Kolian' },
  { value: 3, label: 'P3 — Blok F / Live & Studio', shortLabel: 'P3 Live' },
  { value: 4, label: 'P4 — OnProgress (Virtual)', shortLabel: 'P4 Virtual' },
  { value: 6, label: 'Jangan Pick (Perbaikan / Arsip)', shortLabel: 'Jangan Pick' },
];

const BUILT_IN_ZONE_PREFIX_RE = /^(A|B|C|D|E|R|V|Z|X|F|NEW|BIS|CC|PMK|DF|ST|SORTIR|BELT|CARD|GIFT|BOX|HANGER|AKSESORIS|TRANSIT|TIKTOK|SHOPEE|STUDIO|IGLIVE)$/;

function getColorMeta(color: RackZoneColor) {
  return COLOR_OPTIONS.find((c) => c.value === color) || COLOR_OPTIONS[0];
}

function normArea(a: string): string {
  const s = String(a || '').trim().toLowerCase();
  return s === 'kolian' ? 'koli' : s;
}

function formatZoneCodeRange(z: RackZoneRule): string {
  if (z.staticLocations && z.staticLocations.length > 0) {
    const shown = z.staticLocations.slice(0, 4).join(', ');
    return z.staticLocations.length > 4 ? `${shown} (+${z.staticLocations.length - 4})` : shown;
  }
  const p = String(z.prefix || '').trim().toUpperCase();
  const s = z.padLength > 0 ? String(z.startNum).padStart(z.padLength, '0') : String(z.startNum);
  const e = z.padLength > 0 ? String(z.endNum).padStart(z.padLength, '0') : String(z.endNum);
  return `${p}${s} – ${p}${e}`;
}

interface SimulatedLocationResult {
  code: string;
  area: string;
  isAnomaly: boolean;
  sourceLabel: string;
  pickingPriority: PickingPriorityLevel | 5;
  eligibleForSJ: boolean;
  maxCapacity: number;
  isUnlimited: boolean;
  color: RackZoneColor;
  comparisonGroup?: DealposComparisonGroup;
}

/**
 * Evaluasi kode lokasi secara murni terhadap draftConfig (0 byte egress, tanpa mengubah state global sebelum disimpan).
 */
function simulateLocationAgainstDraft(
  rawCode: string,
  draft: RackCapacityConfig
): SimulatedLocationResult | null {
  const loc = String(rawCode || '').trim().toUpperCase();
  if (!loc) return null;

  const areas = draft.customAreas && draft.customAreas.length > 0 ? draft.customAreas : DEFAULT_CUSTOM_AREAS;
  const groups =
    draft.dealposComparisonGroups && draft.dealposComparisonGroups.length > 0
      ? draft.dealposComparisonGroups
      : DEFAULT_DEALPOS_COMPARISON_GROUPS;

  const findAreaRule = (areaName: string): CustomAreaDefinition | undefined => {
    const key = normArea(areaName);
    return areas.find((a) => normArea(a.name) === key || normArea(a.shortLabel || '') === key);
  };

  const findComparisonGroup = (areaName: string): DealposComparisonGroup | undefined => {
    const key = normArea(areaName);
    return groups.find((g) => (g.wmsAreas || []).some((w) => normArea(w) === key));
  };

  // Tolak kode gabungan / tidak valid
  if (loc === '-' || loc === 'WAREHOUSE' || /[,;/+]/.test(loc)) {
    return {
      code: loc,
      area: 'Anomali',
      isAnomaly: true,
      sourceLabel: 'Kode gabungan / tidak valid',
      pickingPriority: 5,
      eligibleForSJ: false,
      maxCapacity: 0,
      isUnlimited: false,
      color: 'rose',
    };
  }

  let detectedArea = '';
  let sourceLabel = '';
  let maxCapacity = 0;
  let isUnlimited = false;

  // 1. Lokasi Spesifik (overrides)
  const ov = draft.overrides?.[loc];
  if (ov) {
    detectedArea = ov.area || getAreaFromLokasi(loc);
    sourceLabel = 'Lokasi Spesifik (Override)';
    maxCapacity = Number(ov.maxCapacity) || 0;
  }

  // 2. Prefix / Zona Rak (cocokkan statis atau rentang angka)
  if (!detectedArea) {
    const zones = draft.zones || [];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const statics = (z.staticLocations || []).map((s) => String(s || '').trim().toUpperCase());
      if (statics.includes(loc)) {
        detectedArea = z.area;
        sourceLabel = `Zona Statis: ${z.zoneName}`;
        maxCapacity = Number(z.defaultMaxCapacity) || 0;
        isUnlimited = Boolean(z.isUnlimitedCapacity);
        break;
      }
      const pref = String(z.prefix || '').trim().toUpperCase();
      if (!pref) continue;
      if (loc === pref && (!z.endNum || z.endNum <= 0)) {
        detectedArea = z.area;
        sourceLabel = `Zona: ${z.zoneName}`;
        maxCapacity = Number(z.defaultMaxCapacity) || 0;
        isUnlimited = Boolean(z.isUnlimitedCapacity);
        break;
      }
      if (loc.startsWith(pref)) {
        const rest = loc.slice(pref.length);
        if (/^\d+$/.test(rest)) {
          const num = parseInt(rest, 10);
          const inRange =
            z.startNum > 0 && z.endNum >= z.startNum ? num >= z.startNum && num <= z.endNum : true;
          if (inRange) {
            detectedArea = z.area;
            sourceLabel = `Prefix ${pref} (${z.zoneName})`;
            maxCapacity = Number(z.defaultMaxCapacity) || 0;
            isUnlimited = Boolean(z.isUnlimitedCapacity);
            break;
          }
        }
      }
    }
  }

  // 3. Fallback aturan bawaan sistem
  if (!detectedArea) {
    const builtInArea = getAreaFromLokasi(loc);
    if (builtInArea && builtInArea !== 'Anomali') {
      detectedArea = builtInArea;
      sourceLabel = 'Aturan Standar Sistem';
    } else {
      // Cek kecocokan prefix terbuka pada zona kustom (angka di luar rentang)
      const openZone = (draft.zones || []).find((z) => {
        const p = String(z.prefix || '').trim().toUpperCase();
        if (!p || (z.staticLocations && z.staticLocations.length > 0)) return false;
        if (!loc.startsWith(p)) return false;
        return /^\d+$/.test(loc.slice(p.length));
      });
      if (openZone) {
        detectedArea = openZone.area;
        sourceLabel = `Prefix ${openZone.prefix} (di luar rentang ${openZone.startNum}–${openZone.endNum})`;
        maxCapacity = Number(openZone.defaultMaxCapacity) || 0;
        isUnlimited = Boolean(openZone.isUnlimitedCapacity);
      } else {
        detectedArea = 'Anomali';
        sourceLabel = 'Belum terdaftar di Zona / Lokasi Spesifik';
      }
    }
  }

  const areaRule = findAreaRule(detectedArea);
  const isAnomaly = detectedArea === 'Anomali';
  if (areaRule?.isUnlimitedCapacity) isUnlimited = true;
  if (isUnlimited) maxCapacity = 0;

  return {
    code: loc,
    area: detectedArea,
    isAnomaly,
    sourceLabel,
    pickingPriority: isAnomaly ? 5 : (areaRule?.pickingPriority ?? 1),
    eligibleForSJ: isAnomaly ? false : Boolean(areaRule?.eligibleForPengecekanSJ),
    maxCapacity,
    isUnlimited,
    color: isAnomaly ? 'rose' : (areaRule?.color || 'blue'),
    comparisonGroup: isAnomaly ? undefined : findComparisonGroup(detectedArea),
  };
}

export const InventoryAreaLocationSetupTab: React.FC<InventoryAreaLocationSetupTabProps> = ({
  session,
  productCatalog,
  stockRows,
  onNotify,
  onConfigSaved,
  onJumpToCapacity,
}) => {
  const [savedConfig, setSavedConfig] = useState<RackCapacityConfig>(() => loadLocalRackCapacityConfig());
  const [draftConfig, setDraftConfig] = useState<RackCapacityConfig>(() => loadLocalRackCapacityConfig());
  const [subTab, setSubTab] = useState<SetupSubTab>('areas');
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Simulator state (0 byte egress)
  const [simCode, setSimCode] = useState('');

  // Form Area Baru
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaColor, setNewAreaColor] = useState<RackZoneColor>('emerald');
  const [newAreaPriority, setNewAreaPriority] = useState<PickingPriorityLevel>(1);
  const [newAreaSJ, setNewAreaSJ] = useState(true);
  const [newAreaUnlimited, setNewAreaUnlimited] = useState(false);
  const [newAreaDesc, setNewAreaDesc] = useState('');

  // Form Prefix & Zona Rak
  const [zoneSearch, setZoneSearch] = useState('');
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [zoneMode, setZoneMode] = useState<'range' | 'static'>('range');
  const [zoneName, setZoneName] = useState('');
  const [zoneArea, setZoneArea] = useState('Warehouse');
  const [zoneBuilding, setZoneBuilding] = useState('gudang_1');
  const [zonePrefix, setZonePrefix] = useState('');
  const [zoneStart, setZoneStart] = useState('1');
  const [zoneEnd, setZoneEnd] = useState('50');
  const [zonePad, setZonePad] = useState('3');
  const [zoneStaticText, setZoneStaticText] = useState('');
  const [zoneCategory, setZoneCategory] = useState('Umum');
  const [zoneMaxCap, setZoneMaxCap] = useState('30');
  const [zoneUnlimited, setZoneUnlimited] = useState(false);
  const [zoneColor, setZoneColor] = useState<RackZoneColor>('blue');
  const [zoneStorageType, setZoneStorageType] = useState<StorageContainerType>('RACK');
  const [zoneStorageRole, setZoneStorageRole] = useState<StorageRoleTag>('AUTO');
  const [zoneIsMainRack, setZoneIsMainRack] = useState<boolean>(false);
  const [zoneIsActive, setZoneIsActive] = useState<boolean>(true);
  const [zoneInactiveRanges, setZoneInactiveRanges] = useState<string>('');
  const [showPresetConfirm, setShowPresetConfirm] = useState<boolean>(false);

  // Form Lokasi Spesifik (Override)
  const [ovSearch, setOvSearch] = useState('');
  const [ovCode, setOvCode] = useState('');
  const [ovArea, setOvArea] = useState('Warehouse');
  const [ovBuilding, setOvBuilding] = useState('gudang_1');
  const [ovMaxCap, setOvMaxCap] = useState('30');
  const [ovCategory, setOvCategory] = useState('');
  const [ovNotes, setOvNotes] = useState('');
  const [ovIsActive, setOvIsActive] = useState<boolean>(true);
  const [ovIsMainRack, setOvIsMainRack] = useState<boolean>(false);

  // Form Komparasi DealPOS
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [customChannelInput, setCustomChannelInput] = useState<Record<string, string>>({});
  const [previewSkuQuery, setPreviewSkuQuery] = useState('');

  // State Prioritas Picking Multi-Gedung & Staging
  const [selectedPickingChannel, setSelectedPickingChannel] = useState<PickingChannelId>('online');

  // Auto-save debounce & flush-on-unmount khusus Komparasi DealPOS (0ms local sync, 1 write/burst ke Supabase)
  const mountedRef = useRef(true);
  const draftConfigRef = useRef<RackCapacityConfig>(draftConfig);
  draftConfigRef.current = draftConfig;
  const actorNameRef = useRef<string>(session?.name || session?.username || 'Admin');
  actorNameRef.current = session?.name || session?.username || 'Admin';
  const compSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCompDraftRef = useRef<RackCapacityConfig | null>(null);
  const onConfigSavedRef = useRef(onConfigSaved);
  onConfigSavedRef.current = onConfigSaved;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const [compAutoSaveState, setCompAutoSaveState] = useState<'idle' | 'pending' | 'saving' | 'saved'>('idle');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (compSaveTimerRef.current) {
        clearTimeout(compSaveTimerRef.current);
        compSaveTimerRef.current = null;
      }
      const pending = pendingCompDraftRef.current;
      if (pending) {
        pendingCompDraftRef.current = null;
        void persistRackCapacityConfig(pending, actorNameRef.current).catch(() => {});
      }
    };
  }, []);

  // Sinkronisasi awal dari server (Watermark Gate ~150B — 0 byte bila tidak berubah)
  useEffect(() => {
    let alive = true;
    setIsSyncing(true);
    fetchRackCapacityConfig(false)
      .then((remote) => {
        if (!alive) return;
        setSavedConfig(remote);
        setDraftConfig((prev) => {
          // Hanya timpa draft jika user belum mulai mengedit
          const prevStr = JSON.stringify(prev);
          const savedStr = JSON.stringify(savedConfig);
          return prevStr === savedStr ? remote : prev;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setIsSyncing(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const isDirty = useMemo(() => {
    return JSON.stringify(draftConfig) !== JSON.stringify(savedConfig);
  }, [draftConfig, savedConfig]);

  const areasList = useMemo(
    () => (draftConfig.customAreas && draftConfig.customAreas.length > 0 ? draftConfig.customAreas : DEFAULT_CUSTOM_AREAS),
    [draftConfig.customAreas]
  );

  const buildingsList = useMemo(() => draftConfig.buildings || [], [draftConfig.buildings]);

  const comparisonGroups = useMemo(
    () =>
      draftConfig.dealposComparisonGroups && draftConfig.dealposComparisonGroups.length > 0
        ? draftConfig.dealposComparisonGroups
        : DEFAULT_DEALPOS_COMPARISON_GROUPS,
    [draftConfig.dealposComparisonGroups]
  );

  // Hitung statistik rak aktif per area & temuan Anomali di stok fisik saat ini (0 byte egress)
  const stockAnalysis = useMemo(() => {
    const activeLocsByArea = new Map<string, Set<string>>();
    const anomalyLocQty = new Map<string, { pcs: number; skus: number }>();
    const seenLocSku = new Set<string>();

    for (let i = 0; i < stockRows.length; i++) {
      const r = stockRows[i];
      const qty = Number(r.sisa_stok) || 0;
      if (qty === 0) continue;
      const loc = String(r.lokasi || '').trim().toUpperCase();
      if (!loc || loc === '-') continue;
      const sim = simulateLocationAgainstDraft(loc, draftConfig);
      if (!sim) continue;

      const aKey = normArea(sim.area);
      let set = activeLocsByArea.get(aKey);
      if (!set) {
        set = new Set<string>();
        activeLocsByArea.set(aKey, set);
      }
      set.add(loc);

      if (sim.isAnomaly) {
        const cur = anomalyLocQty.get(loc) || { pcs: 0, skus: 0 };
        cur.pcs += qty;
        const lsKey = `${loc}__${r.sku}`;
        if (!seenLocSku.has(lsKey)) {
          seenLocSku.add(lsKey);
          cur.skus += 1;
        }
        anomalyLocQty.set(loc, cur);
      }
    }

    const anomalies = Array.from(anomalyLocQty.entries())
      .map(([lokasi, info]) => ({ lokasi, ...info }))
      .sort((a, b) => b.pcs - a.pcs || a.lokasi.localeCompare(b.lokasi));

    return { activeLocsByArea, anomalies };
  }, [stockRows, draftConfig]);

  const zonesCountByArea = useMemo(() => {
    const m = new Map<string, number>();
    (draftConfig.zones || []).forEach((z) => {
      const k = normArea(z.area);
      m.set(k, (m.get(k) || 0) + 1);
    });
    return m;
  }, [draftConfig.zones]);

  // Deteksi semua channel DealPOS dari productCatalog (100% in-memory, 0 byte egress)
  const discoveredChannels = useMemo(
    () => discoverAvailableDealposChannels(productCatalog),
    [productCatalog]
  );

  const channelsByCategory = useMemo(() => {
    return {
      GUDANG: discoveredChannels.filter((c) => c.category === 'GUDANG'),
      ONLINE: discoveredChannels.filter((c) => c.category === 'ONLINE'),
      STORE: discoveredChannels.filter((c) => c.category === 'STORE'),
      LAINNYA: discoveredChannels.filter((c) => c.category === 'LAINNYA'),
    };
  }, [discoveredChannels]);

  // Live Simulator Lokasi
  const simResult = useMemo(
    () => simulateLocationAgainstDraft(simCode, draftConfig),
    [simCode, draftConfig]
  );

  // Live Preview Komparasi SKU Nyata (0 byte egress)
  const catalogBases = useMemo(() => buildCatalogBases(productCatalog), [productCatalog]);

  const previewSkuData = useMemo(() => {
    const q = previewSkuQuery.trim().toLowerCase();
    let targetBase = catalogBases[0];

    if (q) {
      const found = catalogBases.find(
        (b) => b.skuLower === q || b.skuLower.includes(q) || b.pLower.includes(q)
      );
      if (found) targetBase = found;
      else return null;
    } else {
      // Pilih 1 SKU yang punya stok fisik agar preview langsung informatif
      const activeSku = stockRows.find((r) => (Number(r.sisa_stok) || 0) > 0)?.sku;
      if (activeSku) {
        const clean = String(activeSku).trim().toUpperCase();
        const found = catalogBases.find((b) => b.sku === clean);
        if (found) targetBase = found;
      }
    }

    if (!targetBase) return null;

    const singleMap = new Map<string, StockRealtimeItem[]>();
    const skuStockRows = stockRows.filter(
      (r) => String(r.sku || '').trim().toUpperCase() === targetBase.sku && (Number(r.sisa_stok) || 0) !== 0
    );
    // Terapkan klasifikasi area draft pada preview (tanpa mutasi data asli)
    const simulatedRows: StockRealtimeItem[] = skuStockRows.map((r) => {
      const s = simulateLocationAgainstDraft(r.lokasi, draftConfig);
      return s && !s.isAnomaly ? { ...r, area: s.area } : r;
    });
    if (simulatedRows.length > 0) {
      singleMap.set(targetBase.sku, simulatedRows);
    }

    const composed = composeAreaRows([targetBase], singleMap, comparisonGroups);
    const grouped = groupRowsBySku(composed)[0] || null;
    return { base: targetBase, group: grouped };
  }, [previewSkuQuery, catalogBases, stockRows, draftConfig, comparisonGroups]);

  // Cek area yang belum masuk ke kelompok komparasi mana pun
  const unassignedAreaNames = useMemo(() => {
    const assigned = new Set<string>();
    comparisonGroups.forEach((g) => {
      (g.wmsAreas || []).forEach((a) => assigned.add(normArea(a)));
    });
    return areasList.filter((a) => !assigned.has(normArea(a.name))).map((a) => a.name);
  }, [areasList, comparisonGroups]);

  // ========================================================
  // HANDLERS: SIMPAN / BATAL / RESET
  // ========================================================
  const clearPendingComparisonSave = () => {
    if (compSaveTimerRef.current) {
      clearTimeout(compSaveTimerRef.current);
      compSaveTimerRef.current = null;
    }
    pendingCompDraftRef.current = null;
  };

  const scheduleComparisonAutoSave = (nextDraft: RackCapacityConfig) => {
    draftConfigRef.current = nextDraft;
    setDraftConfig(nextDraft);
    // 0ms local sync ke InventoryView & localStorage tanpa menimpa server watermark (0 byte egress)
    previewLocalRackCapacityConfig(nextDraft);

    pendingCompDraftRef.current = nextDraft;
    setCompAutoSaveState('pending');

    if (compSaveTimerRef.current) {
      clearTimeout(compSaveTimerRef.current);
    }
    compSaveTimerRef.current = setTimeout(() => {
      compSaveTimerRef.current = null;
      const pending = pendingCompDraftRef.current;
      if (!pending) return;

      if (mountedRef.current) setCompAutoSaveState('saving');
      const actorName = actorNameRef.current;
      const normalized = normalizeAndMigrateRackConfig({
        ...pending,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });

      void persistRackCapacityConfig(normalized, actorName)
        .then((saved) => {
          const isLatest = pendingCompDraftRef.current === pending;
          if (isLatest) {
            pendingCompDraftRef.current = null;
          }
          if (mountedRef.current) {
            setSavedConfig(saved);
            if (isLatest) {
              setDraftConfig(saved);
              draftConfigRef.current = saved;
              setCompAutoSaveState('saved');
            }
          }
          onConfigSavedRef.current?.(saved);
        })
        .catch((err: any) => {
          if (mountedRef.current) {
            setCompAutoSaveState('idle');
            onNotifyRef.current?.(
              `Perubahan aktif lokal, namun gagal sinkron ke Supabase: ${err?.message || String(err)}`,
              'error'
            );
          }
        });
    }, 800);
  };

  const commitConfigChange = async (nextDraft: RackCapacityConfig, successMessage: string): Promise<boolean> => {
    clearPendingComparisonSave();
    setCompAutoSaveState('idle');
    setDraftConfig(nextDraft);
    setIsSaving(true);
    try {
      const actorName = session?.name || session?.username || 'Admin';
      const normalized = normalizeAndMigrateRackConfig({
        ...nextDraft,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });
      const saved = await persistRackCapacityConfig(normalized, actorName);
      setSavedConfig(saved);
      setDraftConfig(saved);
      draftConfigRef.current = saved;
      onConfigSaved?.(saved);
      onNotify?.(successMessage, 'success');
      return true;
    } catch (err: any) {
      onNotify?.(
        `Gagal menyimpan ke Supabase (tersimpan sementara di draft, klik Simpan Pengaturan untuk coba lagi): ${err?.message || String(err)}`,
        'error'
      );
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    clearPendingComparisonSave();
    await commitConfigChange(
      draftConfigRef.current,
      'Pengaturan Area, Prefix, Lokasi & Komparasi DealPOS berhasil disimpan dan langsung aktif di seluruh WMS.'
    );
  };

  const handleDiscard = () => {
    clearPendingComparisonSave();
    setCompAutoSaveState('idle');
    setDraftConfig(savedConfig);
    draftConfigRef.current = savedConfig;
    previewLocalRackCapacityConfig(savedConfig);
    setEditingZoneId(null);
    setEditingCompId(null);
    onNotify?.('Perubahan yang belum disimpan telah dibatalkan.', 'info');
  };

  const handleResetDefault = () => {
    const def = getDefaultRackCapacityConfig();
    setDraftConfig(def);
    setConfirmResetOpen(false);
    onNotify?.('Draft dikembalikan ke pengaturan standar. Klik "Simpan Pengaturan" untuk menerapkan.', 'warning');
  };

  // ========================================================
  // HANDLERS: AREA
  // ========================================================
  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const cleanName = newAreaName.trim();
    if (!cleanName) {
      onNotify?.('Masukkan nama Area terlebih dahulu.', 'warning');
      return;
    }
    if (areasList.some((a) => normArea(a.name) === normArea(cleanName))) {
      onNotify?.(`Area "${cleanName}" sudah ada di daftar.`, 'warning');
      return;
    }
    const newArea: CustomAreaDefinition = {
      id: `area_custom_${Date.now()}`,
      name: cleanName,
      shortLabel: cleanName,
      color: newAreaColor,
      pickingPriority: newAreaPriority,
      eligibleForPengecekanSJ: newAreaPriority === 6 ? false : newAreaSJ,
      isUnlimitedCapacity: newAreaUnlimited,
      isBuiltIn: false,
      description: newAreaDesc.trim() || 'Area kustom',
    };
    const nextDraft: RackCapacityConfig = {
      ...draftConfig,
      customAreas: [...(draftConfig.customAreas || DEFAULT_CUSTOM_AREAS), newArea],
    };
    const ok = await commitConfigChange(
      nextDraft,
      `Area "${cleanName}" berhasil disimpan permanen & langsung aktif.`
    );
    if (ok) {
      setNewAreaName('');
      setNewAreaDesc('');
    }
  };

  const handleUpdateArea = (id: string, patch: Partial<CustomAreaDefinition>) => {
    setDraftConfig((prev) => ({
      ...prev,
      customAreas: (prev.customAreas || DEFAULT_CUSTOM_AREAS).map((a) => {
        if (a.id !== id) return a;
        const next = { ...a, ...patch };
        if (next.pickingPriority === 6) {
          next.eligibleForPengecekanSJ = false;
        }
        return next;
      }),
    }));
  };

  const handleDeleteArea = async (area: CustomAreaDefinition) => {
    if (area.isBuiltIn || isSaving) return;
    const usedZones = (draftConfig.zones || []).filter((z) => normArea(z.area) === normArea(area.name)).length;
    if (usedZones > 0) {
      onNotify?.(
        `Area "${area.name}" masih dipakai oleh ${usedZones} zona rak. Pindahkan atau hapus zonanya dulu di tab Prefix & Zona Rak.`,
        'warning'
      );
      return;
    }
    const nextDraft: RackCapacityConfig = {
      ...draftConfig,
      customAreas: (draftConfig.customAreas || DEFAULT_CUSTOM_AREAS).filter((a) => a.id !== area.id),
      dealposComparisonGroups: (draftConfig.dealposComparisonGroups || DEFAULT_DEALPOS_COMPARISON_GROUPS).map((g) => ({
        ...g,
        wmsAreas: (g.wmsAreas || []).filter((w) => normArea(w) !== normArea(area.name)),
      })),
    };
    await commitConfigChange(nextDraft, `Area "${area.name}" dihapus permanen.`);
  };

  // ========================================================
  // HANDLERS: PREFIX & ZONA RAK
  // ========================================================
  const resetZoneForm = () => {
    setEditingZoneId(null);
    setZoneMode('range');
    setZoneName('');
    setZoneArea(areasList[0]?.name || 'Warehouse');
    setZoneBuilding(buildingsList[0]?.id || 'gudang_1');
    setZonePrefix('');
    setZoneStart('1');
    setZoneEnd('50');
    setZonePad('3');
    setZoneStaticText('');
    setZoneCategory('Umum');
    setZoneMaxCap('30');
    setZoneUnlimited(false);
    setZoneColor('blue');
    setZoneStorageType('RACK');
    setZoneStorageRole('AUTO');
    setZoneIsMainRack(false);
    setZoneIsActive(true);
    setZoneInactiveRanges('');
  };

  const startEditZone = (z: RackZoneRule) => {
    setEditingZoneId(z.id);
    const hasStatic = Boolean(z.staticLocations && z.staticLocations.length > 0);
    setZoneMode(hasStatic ? 'static' : 'range');
    setZoneName(z.zoneName || '');
    setZoneArea(z.area || 'Warehouse');
    setZoneBuilding(z.warehouseId || buildingsList[0]?.id || 'gudang_1');
    setZonePrefix(z.prefix || '');
    setZoneStart(String(z.startNum || 1));
    setZoneEnd(String(z.endNum || 50));
    setZonePad(String(z.padLength ?? 3));
    setZoneStaticText((z.staticLocations || []).join(', '));
    setZoneCategory(z.category || 'Umum');
    setZoneMaxCap(String(z.defaultMaxCapacity || 0));
    setZoneUnlimited(Boolean(z.isUnlimitedCapacity));
    setZoneColor(z.color || 'blue');
    setZoneStorageType(resolveZoneStorageType(z));
    setZoneStorageRole(z.storageRole || 'AUTO');
    setZoneIsMainRack(resolveZoneIsMainRack(z));
    setZoneIsActive(z.isActive !== false);
    setZoneInactiveRanges(z.inactiveRanges || '');
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const cleanName = zoneName.trim();
    const cleanArea = zoneArea.trim() || 'Warehouse';
    const areaDef = areasList.find((a) => normArea(a.name) === normArea(cleanArea));
    const effectiveUnlimited = zoneUnlimited || Boolean(areaDef?.isUnlimitedCapacity);

    let nextRule: RackZoneRule;
    if (zoneMode === 'static') {
      const statics = zoneStaticText
        .split(/[\n,]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      if (statics.length === 0) {
        onNotify?.('Masukkan minimal 1 kode lokasi statis (pisahkan dengan koma).', 'warning');
        return;
      }
      const uniqueStatics = Array.from(new Set(statics));
      nextRule = {
        id: editingZoneId || `zone_custom_${Date.now()}`,
        area: cleanArea,
        zoneName: cleanName || `Zona ${uniqueStatics[0]}`,
        prefix: zonePrefix.trim().toUpperCase() || uniqueStatics[0],
        startNum: 0,
        endNum: 0,
        padLength: 0,
        staticLocations: uniqueStatics,
        category: zoneCategory.trim() || 'Umum',
        defaultMaxCapacity: effectiveUnlimited ? 0 : Math.max(1, parseInt(zoneMaxCap, 10) || 30),
        isUnlimitedCapacity: effectiveUnlimited,
        color: zoneColor,
        warehouseId: zoneBuilding,
        storageType: zoneStorageType,
        storageRole: zoneStorageRole,
        isMainRack: zoneStorageRole === 'MAIN_RACK' ? true : zoneStorageRole !== 'AUTO' ? false : zoneIsMainRack,
        isActive: zoneIsActive,
        inactiveRanges: zoneInactiveRanges.trim() || undefined,
      };
    } else {
      const cleanPref = zonePrefix.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!cleanPref) {
        onNotify?.('Masukkan kode Prefix rak (mis. G, M, WH3, BZR).', 'warning');
        return;
      }
      const sNum = Math.max(1, parseInt(zoneStart, 10) || 1);
      const eNum = Math.max(sNum, parseInt(zoneEnd, 10) || sNum);
      if (eNum - sNum > 1500) {
        onNotify?.('Rentang nomor maksimal 1.500 rak per zona agar tetap ringan.', 'warning');
        return;
      }
      const pad = Math.min(4, Math.max(0, parseInt(zonePad, 10) || 0));
      nextRule = {
        id: editingZoneId || `zone_custom_${Date.now()}`,
        area: cleanArea,
        zoneName: cleanName || `Rak ${cleanPref} (${cleanArea})`,
        prefix: cleanPref,
        startNum: sNum,
        endNum: eNum,
        padLength: pad,
        category: zoneCategory.trim() || 'Umum',
        defaultMaxCapacity: effectiveUnlimited ? 0 : Math.max(1, parseInt(zoneMaxCap, 10) || 30),
        isUnlimitedCapacity: effectiveUnlimited,
        color: zoneColor,
        warehouseId: zoneBuilding,
        storageType: zoneStorageType,
        storageRole: zoneStorageRole,
        isMainRack: zoneStorageRole === 'MAIN_RACK' ? true : zoneStorageRole !== 'AUTO' ? false : zoneIsMainRack,
        isActive: zoneIsActive,
        inactiveRanges: zoneInactiveRanges.trim() || undefined,
      };
    }

    const list = draftConfig.zones || [];
    const exists = Boolean(editingZoneId && list.some((z) => z.id === editingZoneId));
    const nextDraft: RackCapacityConfig = {
      ...draftConfig,
      zones: exists ? list.map((z) => (z.id === editingZoneId ? nextRule : z)) : [...list, nextRule],
    };
    const ok = await commitConfigChange(
      nextDraft,
      exists
        ? `Perubahan zona "${nextRule.zoneName}" berhasil disimpan permanen.`
        : `Zona "${nextRule.zoneName}" berhasil ditambahkan & langsung aktif di Kapasitas Rak.`
    );
    if (ok) {
      resetZoneForm();
    }
  };

  const handleToggleZoneActive = async (zone: RackZoneRule) => {
    if (isSaving) return;
    const nextActive = zone.isActive === false;
    const nextDraft: RackCapacityConfig = {
      ...draftConfig,
      zones: (draftConfig.zones || []).map((z) =>
        z.id === zone.id ? { ...z, isActive: nextActive } : z
      ),
    };
    await commitConfigChange(
      nextDraft,
      `Zona "${zone.zoneName}" diubah menjadi ${nextActive ? 'Aktif' : 'Non-Aktif'}.`
    );
  };

  const handleApplyStandardRackKoliPreset = async () => {
    if (isSaving) return;
    const currentZones = [...(draftConfig.zones || [])];
    const wh2Building =
      buildingsList.find((b) => b.id === 'gudang_3_wh_new' || /warehouse\s*2/i.test(b.shortName))?.id ||
      buildingsList[buildingsList.length - 1]?.id ||
      'gudang_3_wh_new';

    const updatedZones: RackZoneRule[] = currentZones.map((z) => {
      const p = String(z.prefix || '').trim().toUpperCase();
      const a = String(z.area || '').trim().toUpperCase();
      const statics = (z.staticLocations || []).map((s) => String(s || '').trim().toUpperCase());

      if (['A', 'B', 'C', 'D', 'E'].includes(p) && a === 'WAREHOUSE') {
        const stdCat =
          p === 'A'
            ? 'Dress, Set, Jumpsuit'
            : p === 'B'
            ? 'Bottom'
            : p === 'C'
            ? 'Top'
            : p === 'D'
            ? 'Sale / Special Conditions'
            : 'Slow Moving';
        return { ...z, category: stdCat, storageRole: 'MAIN_RACK', isMainRack: true, storageType: 'RACK' };
      }
      if (['F', 'G', 'H', 'I', 'J'].includes(p) && (a === 'WAREHOUSE 2' || z.warehouseId === wh2Building)) {
        const stdCat =
          p === 'F'
            ? 'Top'
            : p === 'G'
            ? 'Bottom'
            : p === 'H'
            ? 'Dress, Set, Jumpsuit'
            : p === 'I'
            ? 'Slow Moving'
            : z.category || 'Umum';
        return { ...z, category: stdCat, storageRole: 'MAIN_RACK', isMainRack: true, storageType: 'RACK' };
      }
      if (['R', 'V', 'Z', 'X'].includes(p)) {
        return { ...z, storageRole: 'ACTIVE_KOLI', isMainRack: false, storageType: 'KOLI_BOX' };
      }
      if (/^K[A-J]$/.test(p) || (a === 'KOLIAN' && /^K[A-Z]$/.test(p))) {
        return { ...z, storageRole: 'OVERHEAD_KOLI', isMainRack: false };
      }
      if (['CC', 'DF', 'PMK', 'SORTIR', 'TRANSIT'].includes(p) || statics.includes('TRANSIT') || a === 'PERBAIKAN') {
        return { ...z, storageRole: 'REPAIR_KOLI', isMainRack: false, storageType: 'KOLI_BOX' };
      }
      return z;
    });

    const hasPref = (pref: string) =>
      updatedZones.some(
        (z) =>
          String(z.prefix || '').trim().toUpperCase() === pref ||
          (z.staticLocations || []).some((s) => String(s || '').trim().toUpperCase() === pref)
      );

    // Tambah I & J di WH 2 sebagai Non-Aktif (karena fisik belum tersedia)
    if (!hasPref('I')) {
      updatedZones.push({
        id: `zone_wh2_i`,
        area: areasList.some((a) => normArea(a.name) === 'WAREHOUSE 2') ? 'Warehouse 2' : 'Warehouse',
        zoneName: 'Lokasi I',
        prefix: 'I',
        startNum: 1,
        endNum: 48,
        padLength: 3,
        category: 'Slow Moving',
        defaultMaxCapacity: 70,
        color: 'cyan',
        warehouseId: wh2Building,
        storageType: 'RACK',
        storageRole: 'MAIN_RACK',
        isMainRack: true,
        isActive: false,
      });
    }
    if (!hasPref('J')) {
      updatedZones.push({
        id: `zone_wh2_j`,
        area: areasList.some((a) => normArea(a.name) === 'WAREHOUSE 2') ? 'Warehouse 2' : 'Warehouse',
        zoneName: 'Lokasi J',
        prefix: 'J',
        startNum: 1,
        endNum: 48,
        padLength: 3,
        category: 'Umum',
        defaultMaxCapacity: 70,
        color: 'purple',
        warehouseId: wh2Building,
        storageType: 'RACK',
        storageRole: 'MAIN_RACK',
        isMainRack: true,
        isActive: false,
      });
    }
    if (!hasPref('TRANSIT')) {
      updatedZones.push({
        id: 'zone_repair_transit_literal',
        area: 'Perbaikan',
        zoneName: 'Koli Perbaikan — TRANSIT',
        prefix: 'TRANSIT',
        startNum: 0,
        endNum: 0,
        padLength: 0,
        staticLocations: ['TRANSIT'],
        category: 'Transit (Perbaikan)',
        defaultMaxCapacity: 50,
        color: 'rose',
        warehouseId: wh2Building,
        storageType: 'KOLI_BOX',
        storageRole: 'REPAIR_KOLI',
        isMainRack: false,
        isActive: true,
      });
    }

    const ok = await commitConfigChange(
      { ...draftConfig, zones: updatedZones, slowMovingWindowDays: normalizeSlowMovingWindowDays(draftConfig.slowMovingWindowDays) },
      'Preset standar diterapkan: A/H=Dress·Set·Jumpsuit, B/G=Bottom, C/F=Top, D=Sale/Special, E/I=Slow Moving (I–J Non-Aktif), Koli Aktif R/V/Z/X, Koli Atas K+Rak, & Perbaikan CC/DF/PMK/TRANSIT.'
    );
    if (ok) setShowPresetConfirm(false);
  };

  const handleChangeSlowMovingDays = async (days: SlowMovingWindowDays) => {
    if (isSaving || normalizeSlowMovingWindowDays(draftConfig.slowMovingWindowDays) === days) return;
    await commitConfigChange(
      { ...draftConfig, slowMovingWindowDays: days },
      `Ambang Slow Moving (Rak E / I) diubah ke ${days} hari tanpa penjualan (Online + Store, produk baru dikecualikan).`
    );
  };

  const handleDeleteZone = async (id: string) => {
    if (isSaving) return;
    const target = (draftConfig.zones || []).find((z) => z.id === id);
    const nextDraft: RackCapacityConfig = {
      ...draftConfig,
      zones: (draftConfig.zones || []).filter((z) => z.id !== id),
    };
    await commitConfigChange(
      nextDraft,
      `Zona "${target?.zoneName || id}" dihapus permanen.`
    );
    if (editingZoneId === id) resetZoneForm();
  };

  // ========================================================
  // HANDLERS: LOKASI SPESIFIK (OVERRIDES)
  // ========================================================
  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const code = ovCode.trim().toUpperCase().replace(/[,;/+]/g, '');
    if (!code) {
      onNotify?.('Masukkan kode lokasi spesifik (mis. MEJA-QC, BZR-01, A005).', 'warning');
      return;
    }
    const cleanArea = ovArea.trim() || 'Warehouse';
    const areaDef = areasList.find((a) => normArea(a.name) === normArea(cleanArea));
    const cap = areaDef?.isUnlimitedCapacity ? 0 : Math.max(0, parseInt(ovMaxCap, 10) || 0);

    const nextOv: RackLocationOverride = {
      lokasi: code,
      area: cleanArea,
      warehouseId: ovBuilding || undefined,
      maxCapacity: cap,
      category: ovCategory.trim() || undefined,
      notes: ovNotes.trim() || undefined,
      isActive: ovIsActive,
      isMainRack: ovIsMainRack,
    };

    const nextDraft: RackCapacityConfig = {
      ...draftConfig,
      overrides: {
        ...(draftConfig.overrides || {}),
        [code]: nextOv,
      },
    };
    const ok = await commitConfigChange(
      nextDraft,
      `Lokasi "${code}" (${cleanArea}) berhasil disimpan permanen.`
    );
    if (ok) {
      setOvCode('');
      setOvCategory('');
      setOvNotes('');
      setOvIsActive(true);
      setOvIsMainRack(false);
    }
  };

  const handleEditOverride = (ov: RackLocationOverride) => {
    setOvCode(ov.lokasi);
    setOvArea(ov.area || 'Warehouse');
    setOvBuilding(ov.warehouseId || buildingsList[0]?.id || 'gudang_1');
    setOvMaxCap(String(ov.maxCapacity ?? 30));
    setOvCategory(ov.category || '');
    setOvNotes(ov.notes || '');
    setOvIsActive(ov.isActive !== false);
    setOvIsMainRack(Boolean(ov.isMainRack));
  };

  const handleDeleteOverride = async (code: string) => {
    if (isSaving) return;
    const nextOverrides = { ...(draftConfig.overrides || {}) };
    delete nextOverrides[code];
    const nextDraft: RackCapacityConfig = {
      ...draftConfig,
      overrides: nextOverrides,
    };
    await commitConfigChange(nextDraft, `Lokasi spesifik "${code}" dihapus permanen.`);
  };

  // ========================================================
  // HANDLERS: KOMPARASI DEALPOS (Instant Local Sync + 800ms Debounced Auto-Save)
  // ========================================================
  const getCurrentCompGroups = (cfg: RackCapacityConfig): DealposComparisonGroup[] =>
    cfg.dealposComparisonGroups && cfg.dealposComparisonGroups.length > 0
      ? cfg.dealposComparisonGroups
      : DEFAULT_DEALPOS_COMPARISON_GROUPS;

  const handleAddComparisonGroup = () => {
    const prev = draftConfigRef.current;
    const current = getCurrentCompGroups(prev);
    const newId = `comp_custom_${Date.now()}`;
    const newGroup: DealposComparisonGroup = {
      id: newId,
      label: `Kelompok Baru ${current.length + 1}`,
      color: 'emerald',
      wmsAreas: [],
      dealposChannels: [],
      fallbackChannels: [],
      fallbackAreaOnDpOnly: '',
    };
    const nextDraft: RackCapacityConfig = {
      ...prev,
      dealposComparisonGroups: [...current, newGroup],
    };
    setEditingCompId(newId);
    scheduleComparisonAutoSave(nextDraft);
  };

  const updateComparisonGroup = (id: string, updater: (g: DealposComparisonGroup) => DealposComparisonGroup) => {
    const prev = draftConfigRef.current;
    const current = getCurrentCompGroups(prev);
    const nextDraft: RackCapacityConfig = {
      ...prev,
      dealposComparisonGroups: current.map((g) => (g.id === id ? updater(g) : g)),
    };
    scheduleComparisonAutoSave(nextDraft);
  };

  const handleToggleAreaInComp = (groupId: string, areaName: string) => {
    const key = normArea(areaName);
    const prev = draftConfigRef.current;
    const current = getCurrentCompGroups(prev);
    const target = current.find((g) => g.id === groupId);
    const alreadyInTarget = Boolean(target?.wmsAreas.some((w) => normArea(w) === key));

    const nextDraft: RackCapacityConfig = {
      ...prev,
      dealposComparisonGroups: current.map((g) => {
        if (g.id === groupId) {
          const nextAreas = alreadyInTarget
            ? g.wmsAreas.filter((w) => normArea(w) !== key)
            : [...g.wmsAreas, areaName];
          return {
            ...g,
            wmsAreas: nextAreas,
            fallbackAreaOnDpOnly:
              nextAreas.length > 0 && !nextAreas.some((w) => normArea(w) === normArea(g.fallbackAreaOnDpOnly || ''))
                ? nextAreas[0]
                : g.fallbackAreaOnDpOnly,
          };
        }
        // Jika ditambahkan ke grup target, lepaskan dari grup lain agar tidak tumpang tindih
        if (!alreadyInTarget) {
          return {
            ...g,
            wmsAreas: g.wmsAreas.filter((w) => normArea(w) !== key),
          };
        }
        return g;
      }),
    };
    scheduleComparisonAutoSave(nextDraft);
  };

  const handleToggleChannelInComp = (
    groupId: string,
    code: string,
    field: 'dealposChannels' | 'fallbackChannels'
  ) => {
    const upper = code.trim().toUpperCase();
    if (!upper) return;
    const prev = draftConfigRef.current;
    const current = getCurrentCompGroups(prev);
    const target = current.find((g) => g.id === groupId);
    const turningOn = !(target?.[field] || []).includes(upper);

    const nextDraft: RackCapacityConfig = {
      ...prev,
      dealposComparisonGroups: current.map((g) => {
        if (g.id === groupId) {
          const list = g[field] || [];
          const nextList = turningOn ? [...list, upper] : list.filter((c) => c !== upper);
          const nextFallback =
            field === 'dealposChannels' && !turningOn
              ? (g.fallbackChannels || []).filter((c) => c !== upper)
              : field === 'fallbackChannels'
              ? nextList
              : g.fallbackChannels;
          return {
            ...g,
            [field]: nextList,
            fallbackChannels: nextFallback,
          };
        }
        // Saat sebuah channel diaktifkan eksplisit di grup ini, bersihkan dari fallbackChannels grup lain
        if (field === 'dealposChannels' && turningOn && (g.fallbackChannels || []).includes(upper)) {
          return {
            ...g,
            fallbackChannels: (g.fallbackChannels || []).filter((c) => c !== upper),
          };
        }
        return g;
      }),
    };
    scheduleComparisonAutoSave(nextDraft);
  };

  const handleMoveCompGroup = (idx: number, dir: -1 | 1) => {
    const prev = draftConfigRef.current;
    const current = getCurrentCompGroups(prev);
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= current.length) return;
    const copy = current.slice();
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    scheduleComparisonAutoSave({ ...prev, dealposComparisonGroups: copy });
  };

  const handleDeleteCompGroup = (id: string) => {
    const prev = draftConfigRef.current;
    const current = getCurrentCompGroups(prev);
    if (current.length <= 1) {
      onNotify?.('Minimal harus ada 1 kelompok komparasi DealPOS.', 'warning');
      return;
    }
    const nextDraft: RackCapacityConfig = {
      ...prev,
      dealposComparisonGroups: current.filter((g) => g.id !== id),
    };
    if (editingCompId === id) setEditingCompId(null);
    scheduleComparisonAutoSave(nextDraft);
  };

  // Filter daftar zona & overrides
  const filteredZones = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    const list = draftConfig.zones || [];
    if (!q) return list;
    return list.filter(
      (z) =>
        z.zoneName.toLowerCase().includes(q) ||
        z.prefix.toLowerCase().includes(q) ||
        z.area.toLowerCase().includes(q) ||
        (z.staticLocations || []).some((s) => s.toLowerCase().includes(q))
    );
  }, [draftConfig.zones, zoneSearch]);

  const overridesList = useMemo(() => {
    const q = ovSearch.trim().toLowerCase();
    const list = Object.values(draftConfig.overrides || {}).sort((a, b) =>
      a.lokasi.localeCompare(b.lokasi, undefined, { numeric: true })
    );
    if (!q) return list;
    return list.filter(
      (o) =>
        o.lokasi.toLowerCase().includes(q) ||
        (o.area || '').toLowerCase().includes(q) ||
        (o.notes || '').toLowerCase().includes(q)
    );
  }, [draftConfig.overrides, ovSearch]);

  const subTabs: ExpandingTabItem<SetupSubTab>[] = useMemo(
    () => [
      {
        id: 'areas',
        label: `Area & Prioritas (${areasList.length})`,
        shortLabel: 'Area',
        desktopLabel: `Area (${areasList.length})`,
        icon: Layers,
      },
      {
        id: 'zones',
        label: `Prefix & Zona Rak (${(draftConfig.zones || []).length})`,
        shortLabel: 'Prefix',
        desktopLabel: `Prefix & Zona (${(draftConfig.zones || []).length})`,
        icon: Warehouse,
      },
      {
        id: 'overrides',
        label: `Lokasi Spesifik (${Object.keys(draftConfig.overrides || {}).length})`,
        shortLabel: 'Lokasi',
        desktopLabel: `Lokasi Spesifik (${Object.keys(draftConfig.overrides || {}).length})`,
        icon: MapPin,
        badge: stockAnalysis.anomalies.length > 0 ? stockAnalysis.anomalies.length : undefined,
      },
      {
        id: 'dealpos',
        label: `Komparasi DealPOS (${comparisonGroups.length})`,
        shortLabel: 'DealPOS',
        desktopLabel: `Komparasi DealPOS (${comparisonGroups.length})`,
        icon: GitCompare,
      },
      {
        id: 'picking',
        label: 'Prioritas Picking & Staging',
        shortLabel: 'Picking',
        desktopLabel: 'Prioritas Picking',
        icon: ListOrdered,
      },
    ],
    [areasList.length, draftConfig.zones, draftConfig.overrides, comparisonGroups.length, stockAnalysis.anomalies.length]
  );

  return (
    <div className="space-y-3 w-full max-w-full">
      {/* ========================================================
          HEADER AKSI TERPUSAT (Anti-Collision Flex-Wrap)
         ======================================================== */}
      <div className="bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-[240px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                Setup Area, Prefix, Lokasi & Komparasi DealPOS
              </h2>
              {isDirty ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  Belum Disimpan
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <Check className="w-3 h-3" />
                  <span>{isSyncing ? 'Menyinkronkan…' : 'Tersinkron'}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Tambahkan Area baru, pola prefix rak, atau lokasi spesifik agar langsung dikenali otomatis (bukan Anomali) di Inventory, Kapasitas Rak, Scanner, dan Picking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onJumpToCapacity && (
              <button
                type="button"
                onClick={onJumpToCapacity}
                className="h-9 px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Warehouse className="w-3.5 h-3.5 text-slate-500" />
                <span>Kapasitas Rak</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmResetOpen((v) => !v)}
              className="h-9 px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Standar</span>
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={handleDiscard}
                className="h-9 px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batal</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !isDirty}
              className={`h-9 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                isDirty && !isSaving
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Menyimpan…' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        </div>

        {/* Konfirmasi Reset Standar Inline (tanpa window.confirm) */}
        {confirmResetOpen && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-amber-900 dark:text-amber-200">
              Kembalikan seluruh Area, Prefix, Lokasi Spesifik, dan Komparasi DealPOS ke bawaan standar WMS? (Belum tersimpan sebelum Anda klik Simpan Pengaturan).
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="h-8 px-3 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleResetDefault}
                className="h-8 px-3 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
              >
                Ya, Reset Draft
              </button>
            </div>
          </div>
        )}

        {/* Bar Uji Kode Lokasi Cepat (0 Byte Egress) */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={simCode}
              onChange={(e) => setSimCode(e.target.value)}
              placeholder="Uji kode lokasi (mis. G001, MEJA-QC, A005)..."
              className="w-full h-9 pl-8 pr-8 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
            {simCode && (
              <button
                type="button"
                onClick={() => setSimCode('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Hapus uji lokasi"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {simResult ? (
            <div className="flex flex-wrap items-center gap-2 text-xs flex-1 min-w-0">
              {simResult.isAnomaly ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Anomali (Belum Dikenali)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Valid · {simResult.area}</span>
                </span>
              )}
              <span className="text-slate-500 dark:text-slate-400">
                Sumber: <strong className="text-slate-700 dark:text-slate-200">{simResult.sourceLabel}</strong>
              </span>
              {!simResult.isAnomaly && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Picking:{' '}
                    <strong>
                      {PICKING_PRIORITY_OPTIONS.find((p) => p.value === simResult.pickingPriority)?.shortLabel || 'P1'}
                    </strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Kapasitas:{' '}
                    <strong className="font-mono">
                      {simResult.isUnlimited ? 'Tanpa Batas' : simResult.maxCapacity > 0 ? `${simResult.maxCapacity} pcs` : 'Default'}
                    </strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Komparasi:{' '}
                    <strong>{simResult.comparisonGroup ? simResult.comparisonGroup.label : 'Fisik Saja'}</strong>
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span>Ketik kode lokasi apa pun untuk memeriksa apakah sistem membacanya otomatis sebelum disimpan.</span>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================
          SUB-TAB NAVIGASI
         ======================================================== */}
      <div className="bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-2 shadow-2xs">
        <MobileExpandingTabs
          items={subTabs}
          variant="pill"
          activeId={subTab}
          onChange={(id) => setSubTab(id as SetupSubTab)}
          ariaLabel="Sub-menu Setup Area & Lokasi"
        />
      </div>

      {/* ========================================================
          SUB-TAB 1: AREA & PRIORITAS
         ======================================================== */}
      {subTab === 'areas' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
          {/* Daftar Area */}
          <div className="xl:col-span-8 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Daftar Area Gudang</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Atur warna label, urutan prioritas picking, visibilitas Pengecekan SJ, dan mode kapasitas per Area.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-slate-500">{areasList.length} area</span>
            </div>

            <div className="px-4 py-2 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-indigo-900/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-indigo-800 dark:text-indigo-200">
              <span>
                <strong>Hierarki 2-lapis:</strong> Urutan <strong>Gedung</strong> per jalur di tab{' '}
                <strong>Prioritas Picking</strong> dijalankan pertama, lalu <strong>P1 → P2 → P3 → P4</strong> di
                dalam tiap gedung (sehingga <strong>WAREHOUSE</strong> &amp; <strong>WAREHOUSE 2</strong> sama-sama{' '}
                <strong>P1</strong> di gedungnya masing-masing).
              </span>
              <button
                type="button"
                onClick={() => setSubTab('picking')}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Atur Urutan Gedung →
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {areasList.map((area) => {
                const colorMeta = getColorMeta(area.color);
                const activeCount = stockAnalysis.activeLocsByArea.get(normArea(area.name))?.size || 0;
                const zoneCount = zonesCountByArea.get(normArea(area.name)) || 0;

                return (
                  <div key={area.id} className="p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-extrabold uppercase border ${colorMeta.badge}`}
                        >
                          {area.name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {area.isBuiltIn ? 'Standar' : 'Kustom'} · {zoneCount} zona · {activeCount} rak berstok
                        </span>
                      </div>
                      {!area.isBuiltIn && (
                        <button
                          type="button"
                          onClick={() => handleDeleteArea(area)}
                          className="h-8 px-2.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer"
                          title="Hapus Area kustom"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      {/* Prioritas Picking */}
                      <div className="sm:col-span-5">
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Prioritas Picking
                        </label>
                        <select
                          value={area.pickingPriority}
                          onChange={(e) =>
                            handleUpdateArea(area.id, {
                              pickingPriority: Number(e.target.value) as PickingPriorityLevel,
                            })
                          }
                          className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                        >
                          {PICKING_PRIORITY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Warna */}
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Warna Label
                        </label>
                        <select
                          value={area.color}
                          onChange={(e) =>
                            handleUpdateArea(area.id, { color: e.target.value as RackZoneColor })
                          }
                          className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                        >
                          {COLOR_OPTIONS.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Toggle SJ & Unlimited */}
                      <div className="sm:col-span-4 flex flex-wrap items-center gap-3 pt-3 sm:pt-4">
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={area.eligibleForPengecekanSJ}
                            disabled={area.pickingPriority === 6}
                            onChange={(e) =>
                              handleUpdateArea(area.id, { eligibleForPengecekanSJ: e.target.checked })
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Saran SJ</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(area.isUnlimitedCapacity)}
                            onChange={(e) =>
                              handleUpdateArea(area.id, { isUnlimitedCapacity: e.target.checked })
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>Tanpa Batas Kapasitas</span>
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Form Tambah Area Baru */}
          <form
            onSubmit={handleAddArea}
            className="xl:col-span-4 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 h-fit shadow-2xs"
          >
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Tambah Area Baru</h3>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Nama Area
              </label>
              <input
                type="text"
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
                placeholder="Contoh: Gudang 3, Bazaar, Sample VIP"
                className="w-full h-9 px-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Warna Label
                </label>
                <select
                  value={newAreaColor}
                  onChange={(e) => setNewAreaColor(e.target.value as RackZoneColor)}
                  className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {COLOR_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Prioritas Picking
                </label>
                <select
                  value={newAreaPriority}
                  onChange={(e) => setNewAreaPriority(Number(e.target.value) as PickingPriorityLevel)}
                  className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {PICKING_PRIORITY_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tipe Wadah Penyimpanan
              </label>
              <select
                value={zoneStorageType}
                onChange={(e) => setZoneStorageType(e.target.value as StorageContainerType)}
                className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="RACK">Rak Bertingkat (Tampilan Rak + Koli Atas)</option>
                <option value="KOLI_BOX">Koli / Box (Kolian, Perbaikan CC/DF, Transit)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAreaPriority === 6 ? false : newAreaSJ}
                  disabled={newAreaPriority === 6}
                  onChange={(e) => setNewAreaSJ(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Tampilkan sebagai saran lokasi di Pengecekan SJ</span>
              </label>
              <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tipe Wadah Penyimpanan
              </label>
              <select
                value={zoneStorageType}
                onChange={(e) => setZoneStorageType(e.target.value as StorageContainerType)}
                className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="RACK">Rak Bertingkat (Tampilan Rak + Koli Atas)</option>
                <option value="KOLI_BOX">Koli / Box (Kolian, Perbaikan CC/DF, Transit)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAreaUnlimited}
                  onChange={(e) => setNewAreaUnlimited(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Kapasitas tanpa batas (tidak dianggap penuh di Kapasitas Rak)</span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Keterangan (Opsional)
              </label>
              <input
                type="text"
                value={newAreaDesc}
                onChange={(e) => setNewAreaDesc(e.target.value)}
                placeholder="Mis. Stok event bazaar / gudang ekspansi"
                className="w-full h-9 px-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full h-9 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Menyimpan…' : 'Simpan & Aktifkan Area'}</span>
            </button>
          </form>
        </div>
      )}

      {/* ========================================================
          SUB-TAB 2: PREFIX & ZONA RAK
         ======================================================== */}
      {subTab === 'zones' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
          {/* Form Tambah / Edit Zona */}
          <form
            onSubmit={handleSaveZone}
            className="xl:col-span-4 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 h-fit shadow-2xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                {editingZoneId ? (
                  <Edit3 className="w-4 h-4 text-amber-600" />
                ) : (
                  <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                )}
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {editingZoneId ? 'Edit Prefix / Zona Rak' : 'Tambah Prefix / Zona Rak'}
                </h3>
              </div>
              {editingZoneId && (
                <button
                  type="button"
                  onClick={resetZoneForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>

            {/* Mode: Rentang vs Statis */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setZoneMode('range')}
                className={`h-8 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  zoneMode === 'range'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Rentang Prefix
              </button>
              <button
                type="button"
                onClick={() => setZoneMode('static')}
                className={`h-8 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  zoneMode === 'static'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Daftar Statis
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Nama Zona
              </label>
              <input
                type="text"
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                placeholder="Mis. Rak G (Gudang 3) atau Meja Bazaar"
                className="w-full h-9 px-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Area Tujuan
                </label>
                <select
                  value={zoneArea}
                  onChange={(e) => {
                    const nextArea = e.target.value;
                    setZoneArea(nextArea);
                    if (!editingZoneId) {
                      setZoneStorageType(resolveZoneStorageType(nextArea));
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {areasList.map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Gedung / Ruko
                </label>
                <select
                  value={zoneBuilding}
                  onChange={(e) => setZoneBuilding(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {buildingsList.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.shortName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {zoneMode === 'range' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-4 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Prefix Kode
                    </label>
                    <input
                      type="text"
                      value={zonePrefix}
                      onChange={(e) => setZonePrefix(e.target.value.toUpperCase())}
                      placeholder="G / WH3 / BZR"
                      className="w-full h-9 px-2.5 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Mulai
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={zoneStart}
                      onChange={(e) => setZoneStart(e.target.value)}
                      className="w-full h-9 px-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Sampai
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={zoneEnd}
                      onChange={(e) => setZoneEnd(e.target.value)}
                      className="w-full h-9 px-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span>Digit angka:</span>
                    <select
                      value={zonePad}
                      onChange={(e) => setZonePad(e.target.value)}
                      className="h-7 px-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="0">Tanpa nol (1)</option>
                      <option value="2">2 digit (01)</option>
                      <option value="3">3 digit (001)</option>
                    </select>
                  </div>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                    {zonePrefix.trim()
                      ? `${zonePrefix.trim().toUpperCase()}${String(Math.max(1, parseInt(zoneStart, 10) || 1)).padStart(parseInt(zonePad, 10) || 0, '0')}–${zonePrefix.trim().toUpperCase()}${String(Math.max(1, parseInt(zoneEnd, 10) || 1)).padStart(parseInt(zonePad, 10) || 0, '0')}`
                      : 'Contoh: G001–G050'}
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Daftar Kode Lokasi (pisahkan dengan koma)
                </label>
                <textarea
                  rows={3}
                  value={zoneStaticText}
                  onChange={(e) => setZoneStaticText(e.target.value.toUpperCase())}
                  placeholder="Contoh: BZR-1, BZR-2, DISPLAY-VIP, MEJA-EVENT"
                  className="w-full p-2.5 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Kategori
                </label>
                <input
                  type="text"
                  value={zoneCategory}
                  onChange={(e) => setZoneCategory(e.target.value)}
                  placeholder="Umum"
                  className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Maks/Rak
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={zoneUnlimited}
                  value={zoneUnlimited ? '0' : zoneMaxCap}
                  onChange={(e) => setZoneMaxCap(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Warna
                </label>
                <select
                  value={zoneColor}
                  onChange={(e) => setZoneColor(e.target.value as RackZoneColor)}
                  className="w-full h-9 px-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {COLOR_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tag Peran Lokasi (Replenish &amp; Koli)
              </label>
              <select
                value={zoneStorageRole}
                onChange={(e) => {
                  const next = e.target.value as StorageRoleTag;
                  setZoneStorageRole(next);
                  if (next === 'MAIN_RACK') {
                    setZoneIsMainRack(true);
                    setZoneStorageType('RACK');
                  } else if (next === 'ACTIVE_KOLI' || next === 'REPAIR_KOLI') {
                    setZoneIsMainRack(false);
                    setZoneStorageType('KOLI_BOX');
                  } else if (next === 'OVERHEAD_KOLI') {
                    setZoneIsMainRack(false);
                  }
                }}
                className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="AUTO">Otomatis (Ikuti Area &amp; Prefix)</option>
                <option value="MAIN_RACK">Rak Utama (A–E, F–J — Target Replenish)</option>
                <option value="ACTIVE_KOLI">Koli Stok Aktif (R, V, Z, X)</option>
                <option value="OVERHEAD_KOLI">Koli Atas Rak (K+Prefix, mis. KA/KF/KI)</option>
                <option value="REPAIR_KOLI">Koli Perbaikan (CC, DF, PMK, TRANSIT)</option>
              </select>
              {zonePrefix.trim() && (zoneStorageRole === 'MAIN_RACK' || zoneIsMainRack) && (
                <p className="text-[10.5px] text-slate-500 mt-1">
                  Prefix Koli ke depan untuk rak ini:{' '}
                  <strong className="font-mono text-indigo-600 dark:text-indigo-400">
                    {getSuggestedOverheadKoliPrefix(zonePrefix)}001–{getSuggestedOverheadKoliPrefix(zonePrefix)}004
                  </strong>
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tipe Wadah Penyimpanan
              </label>
              <select
                value={zoneStorageType}
                onChange={(e) => setZoneStorageType(e.target.value as StorageContainerType)}
                className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="RACK">Rak Bertingkat (Tampilan Rak + Koli Atas)</option>
                <option value="KOLI_BOX">Koli / Box (Kolian, Perbaikan CC/DF, Transit)</option>
              </select>
            </div>

            {zoneMode === 'range' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Rentang Lokasi Non-Aktif (Opsional)
                </label>
                <input
                  type="text"
                  value={zoneInactiveRanges}
                  onChange={(e) => setZoneInactiveRanges(e.target.value.toUpperCase())}
                  placeholder="Mis. F025-F048 atau 25-48, 50"
                  className="w-full h-9 px-3 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                {(() => {
                  const previewZone: RackZoneRule = {
                    id: 'preview',
                    area: zoneArea,
                    zoneName: zoneName || 'Preview',
                    prefix: zonePrefix.trim().toUpperCase(),
                    startNum: Math.max(1, parseInt(zoneStart, 10) || 1),
                    endNum: Math.max(1, parseInt(zoneEnd, 10) || 1),
                    padLength: Math.min(4, Math.max(0, parseInt(zonePad, 10) || 0)),
                    category: zoneCategory,
                    defaultMaxCapacity: 30,
                    color: zoneColor,
                    inactiveRanges: zoneInactiveRanges,
                  };
                  const expanded = expandZoneLocations(previewZone);
                  const inactSet = parseInactiveLocationsSet(previewZone);
                  if (expanded.length === 0 || inactSet.size === 0) {
                    return (
                      <p className="text-[10.5px] text-slate-400 mt-1">
                        Lokasi non-aktif otomatis disembunyikan dari kapasitas &amp; replenish (kecuali masih ada stok fisik).
                      </p>
                    );
                  }
                  const inactCount = expanded.filter((l) => inactSet.has(l)).length;
                  const actCount = Math.max(0, expanded.length - inactCount);
                  return (
                    <p className="text-[10.5px] font-mono text-amber-700 dark:text-amber-300 mt-1">
                      {actCount} aktif · {inactCount} non-aktif (dari {expanded.length} lokasi)
                    </p>
                  );
                })()}
              </div>
            )}

            <div className="space-y-1.5 pt-0.5">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={zoneIsActive}
                  onChange={(e) => setZoneIsActive(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Zona <strong>Aktif</strong> (bila dimatikan, seluruh rak zona disembunyikan &amp; dikecualikan dari replenish)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={zoneStorageRole === 'MAIN_RACK' ? true : zoneIsMainRack}
                  disabled={zoneStorageRole !== 'AUTO' && zoneStorageRole !== 'MAIN_RACK'}
                  onChange={(e) => {
                    setZoneIsMainRack(e.target.checked);
                    if (e.target.checked) setZoneStorageRole('MAIN_RACK');
                    else if (zoneStorageRole === 'MAIN_RACK') setZoneStorageRole('AUTO');
                  }}
                  className="rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                />
                <span>Tandai sebagai <strong>Rak Utama</strong> (target replenish &amp; picking utama)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={zoneUnlimited}
                  onChange={(e) => setZoneUnlimited(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Kapasitas tanpa batas pada zona ini</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full h-9 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              {editingZoneId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{isSaving ? 'Menyimpan…' : editingZoneId ? 'Simpan Perubahan Zona' : 'Simpan & Aktifkan Zona'}</span>
            </button>
          </form>

          {/* Daftar Zona */}
          <div className="xl:col-span-8 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Daftar Prefix & Zona Rak</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Semua prefix di bawah ini dibaca otomatis oleh Scanner, Inventory, Kapasitas Rak, dan Replenish.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setShowPresetConfirm((v) => !v)}
                    className="h-8 px-2.5 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Preset Standar WH 1/2 &amp; Koli</span>
                  </button>
                  <div className="relative flex-1 sm:w-52">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={zoneSearch}
                      onChange={(e) => setZoneSearch(e.target.value)}
                      placeholder="Cari prefix / zona / area..."
                      className="w-full h-8 pl-8 pr-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              {showPresetConfirm && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-indigo-200 dark:border-indigo-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-[200px] flex-1 text-slate-700 dark:text-slate-200 leading-relaxed">
                    Menyelaraskan kategori &amp; peran: <strong>A/H</strong> Dress·Set·Jumpsuit, <strong>B/G</strong> Bottom, <strong>C/F</strong> Top, <strong>D</strong> Sale/Special Conditions, <strong>E/I</strong> Slow Moving (<strong>I–J Non-Aktif</strong> di WH 2), <strong>R/V/Z/X</strong> Koli Aktif, <strong>KA–KJ</strong> Koli Atas, &amp; <strong>CC/DF/PMK/TRANSIT</strong> Koli Perbaikan.
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowPresetConfirm(false)}
                      className="h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleApplyStandardRackKoliPreset}
                      className="h-8 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer disabled:opacity-60"
                    >
                      {isSaving ? 'Menerapkan…' : 'Terapkan Sekarang'}
                    </button>
                  </div>
                </div>
              )}

              {/* Ambang Slow Moving (Rak E / I) — Dapat diubah sewaktu-waktu */}
              <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="min-w-[220px] flex-1 space-y-0.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    Ambang Slow Moving (Rak E · WH 1 &amp; I · WH 2)
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Gabungan penjualan Online + Store (produk baru belum pernah terjual tahun ini tetap dikecualikan). Sale/Special: prioritas D → E → I → Koli WH 2 (dari WH 2 langsung ke Koli).
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                  {SLOW_MOVING_WINDOW_OPTIONS.map((opt) => {
                    const active =
                      normalizeSlowMovingWindowDays(draftConfig.slowMovingWindowDays) === opt.days;
                    return (
                      <button
                        key={opt.days}
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleChangeSlowMovingDays(opt.days)}
                        className={`h-8 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                          active
                            ? 'bg-white dark:bg-[#131d31] text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[600px] overflow-auto">
              {filteredZones.map((z) => {
                const colorMeta = getColorMeta(z.color);
                const bName = buildingsList.find((b) => b.id === z.warehouseId)?.shortName || 'Gudang 1';
                const isCustom = !BUILT_IN_ZONE_PREFIX_RE.test(String(z.prefix || '').toUpperCase());
                const zActive = z.isActive !== false;
                const zRole = resolveZoneStorageRole(z);
                const zIsMain = resolveZoneIsMainRack(z);
                const partialInact = parseInactiveLocationsSet(z);
                const expandedCnt = expandZoneLocations(z).length;
                const inactCnt = expandedCnt > 0 ? expandZoneLocations(z).filter((l) => partialInact.has(l)).length : 0;

                const roleBadge = zIsMain
                  ? { text: 'Rak Utama', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800' }
                  : zRole === 'ACTIVE_KOLI'
                  ? { text: 'Koli Aktif', cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800' }
                  : zRole === 'OVERHEAD_KOLI'
                  ? { text: 'Koli Atas', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800' }
                  : zRole === 'REPAIR_KOLI'
                  ? { text: 'Koli Perbaikan', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800' }
                  : null;

                return (
                  <div
                    key={z.id}
                    className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
                      editingZoneId === z.id ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                    } ${!zActive ? 'opacity-65 bg-slate-50/70 dark:bg-slate-900/40' : ''}`}
                  >
                    <div className="min-w-[200px] flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-xs text-slate-900 dark:text-white">{z.zoneName}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${colorMeta.badge}`}>
                          {z.area}
                        </span>
                        {roleBadge && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${roleBadge.cls}`}>
                            {roleBadge.text}
                          </span>
                        )}
                        {!zActive && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                            Non-Aktif
                          </span>
                        )}
                        {zActive && inactCnt > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                            {inactCnt} non-aktif
                          </span>
                        )}
                        {isCustom && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            Kustom
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                          {formatZoneCodeRange(z)}
                        </span>
                        <span>·</span>
                        <span>{bName}</span>
                        <span>·</span>
                        <span>
                          Kapasitas:{' '}
                          <strong className="font-mono text-slate-700 dark:text-slate-200">
                            {z.isUnlimitedCapacity ? 'Tanpa Batas' : `${z.defaultMaxCapacity} pcs/rak`}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          {resolveZoneStorageType(z) === 'KOLI_BOX' ? 'Wadah: Koli/Box' : 'Wadah: Rak'}
                        </span>
                        {z.inactiveRanges && (
                          <>
                            <span>·</span>
                            <span className="font-mono text-amber-700 dark:text-amber-300">
                              Non-aktif: {z.inactiveRanges}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleZoneActive(z)}
                        disabled={isSaving}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors disabled:opacity-50 ${
                          zActive
                            ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            : 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        }`}
                        title={zActive ? 'Non-aktifkan seluruh lokasi zona ini' : 'Aktifkan kembali zona ini'}
                      >
                        {zActive ? 'Non-Aktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditZone(z)}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteZone(z.id)}
                        className="h-8 px-2 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Hapus zona"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredZones.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-400">
                  Tidak ada zona yang cocok dengan pencarian.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          SUB-TAB 3: LOKASI SPESIFIK (OVERRIDES) & DETEKSI ANOMALI
         ======================================================== */}
      {subTab === 'overrides' && (
        <div className="space-y-3">
          {/* Deteksi Anomali Aktif di Stok Fisik (0 Byte Egress) */}
          {stockAnalysis.anomalies.length > 0 && (
            <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Terdeteksi {stockAnalysis.anomalies.length} lokasi berstok yang saat ini terbaca Anomali
                  </span>
                </div>
                <span className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                  Klik lokasi di bawah untuk langsung mendaftarkannya sebagai Lokasi Spesifik yang valid.
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {stockAnalysis.anomalies.slice(0, 20).map((item) => (
                  <button
                    key={item.lokasi}
                    type="button"
                    onClick={() => {
                      setOvCode(item.lokasi);
                      setOvNotes(`Didaftarkan dari temuan stok aktif (${item.pcs} pcs)`);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 cursor-pointer transition-colors"
                  >
                    <span>{item.lokasi}</span>
                    <span className="text-[10px] font-sans font-semibold text-amber-600 dark:text-amber-400">
                      ({item.pcs} pcs)
                    </span>
                    <Plus className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            {/* Form Tambah / Edit Lokasi Spesifik */}
            <form
              onSubmit={handleSaveOverride}
              className="xl:col-span-4 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 h-fit shadow-2xs"
            >
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Daftarkan Lokasi Spesifik
                </h3>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Prioritas tertinggi: lokasi di sini selalu dibaca sebagai Area yang Anda pilih (tidak akan dianggap Anomali) dan otomatis muncul di Kapasitas Rak.
              </p>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Kode Lokasi
                </label>
                <input
                  type="text"
                  value={ovCode}
                  onChange={(e) => setOvCode(e.target.value.toUpperCase())}
                  placeholder="Contoh: MEJA-QC, BZR-01, RAK-VIP, A005"
                  className="w-full h-9 px-3 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Area
                  </label>
                  <select
                    value={ovArea}
                    onChange={(e) => setOvArea(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    {areasList.map((a) => (
                      <option key={a.id} value={a.name}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Gedung / Ruko
                  </label>
                  <select
                    value={ovBuilding}
                    onChange={(e) => setOvBuilding(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    {buildingsList.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.shortName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Kapasitas Maks (pcs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={ovMaxCap}
                    onChange={(e) => setOvMaxCap(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Kategori (Opsional)
                  </label>
                  <input
                    type="text"
                    value={ovCategory}
                    onChange={(e) => setOvCategory(e.target.value)}
                    placeholder="Dress / Sample"
                    className="w-full h-9 px-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={ovNotes}
                  onChange={(e) => setOvNotes(e.target.value)}
                  placeholder="Mis. Meja pengecekan barang baru"
                  className="w-full h-9 px-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5 pt-0.5">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ovIsActive}
                    onChange={(e) => setOvIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Lokasi <strong>Aktif</strong> (matikan untuk menyembunyikan dari kapasitas &amp; replenish)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ovIsMainRack}
                    onChange={(e) => setOvIsMainRack(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Tandai sebagai <strong>Rak Utama</strong></span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full h-9 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan…' : 'Simpan & Aktifkan Lokasi'}</span>
              </button>
            </form>

            {/* Daftar Lokasi Spesifik */}
            <div className="xl:col-span-8 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Lokasi Spesifik Terdaftar ({overridesList.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Daftar lokasi tunggal atau penyesuaian kapasitas rak tertentu.
                  </p>
                </div>
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ovSearch}
                    onChange={(e) => setOvSearch(e.target.value)}
                    placeholder="Cari kode lokasi / area..."
                    className="w-full h-8 pl-8 pr-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              {overridesList.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Belum ada lokasi spesifik terdaftar. Tambahkan kode lokasi khusus di formulir sebelah kiri.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[540px] overflow-auto">
                  {overridesList.map((ov) => {
                    const areaDef = areasList.find((a) => normArea(a.name) === normArea(ov.area || ''));
                    const colorMeta = getColorMeta(areaDef?.color || 'blue');
                    const bName = buildingsList.find((b) => b.id === ov.warehouseId)?.shortName;

                    return (
                      <div key={ov.lokasi} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-[180px] flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                              {ov.lokasi}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${colorMeta.badge}`}>
                              {ov.area || 'Warehouse'}
                            </span>
                            {ov.isMainRack && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                                Rak Utama
                              </span>
                            )}
                            {ov.isActive === false && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                                Non-Aktif
                              </span>
                            )}
                            {bName && (
                              <span className="text-[11px] text-slate-400">{bName}</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-2">
                            <span>
                              Kapasitas:{' '}
                              <strong className="font-mono text-slate-700 dark:text-slate-200">
                                {ov.maxCapacity > 0 ? `${ov.maxCapacity} pcs` : 'Tanpa Batas / Default'}
                              </strong>
                            </span>
                            {ov.category && <span>· {ov.category}</span>}
                            {ov.notes && <span className="italic">· {ov.notes}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditOverride(ov)}
                            className="h-8 px-2.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteOverride(ov.lokasi)}
                            className="h-8 px-2 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Hapus lokasi spesifik"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          SUB-TAB 4: KOMPARASI DEALPOS KUSTOM + PREVIEW SKU NYATA
         ======================================================== */}
      {subTab === 'dealpos' && (
        <div className="space-y-3">
          {unassignedAreaNames.length > 0 && (
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2">
              <Tag className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Area belum dipasangkan ke kelompok komparasi:{' '}
                <strong className="text-slate-900 dark:text-white">{unassignedAreaNames.join(', ')}</strong>. Stok fisiknya tetap tampil di tabel Inventory sebagai blok <em>Fisik Saja</em>.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            {/* Daftar Kelompok Komparasi */}
            <div className="xl:col-span-8 space-y-3">
              <div className="bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Aturan Komparasi Stok Fisik vs DealPOS
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        compAutoSaveState === 'pending' || compAutoSaveState === 'saving'
                          ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                          : compAutoSaveState === 'saved'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700'
                      }`}
                    >
                      {compAutoSaveState === 'pending' || compAutoSaveState === 'saving'
                        ? 'Menyimpan...'
                        : compAutoSaveState === 'saved'
                        ? 'Tersimpan otomatis'
                        : 'Auto-sync aktif'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Pasangkan Area fisik WMS dengan satu atau beberapa channel DealPOS. Setiap perubahan langsung tampil di tabel Inventory dan tersimpan otomatis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddComparisonGroup}
                  className="h-9 px-3 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Kelompok</span>
                </button>
              </div>

              {comparisonGroups.map((grp, idx) => {
                const colorMeta = getColorMeta(grp.color);
                const isExpanded = editingCompId === grp.id || comparisonGroups.length <= 3;

                return (
                  <div
                    key={grp.id}
                    className="bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs"
                  >
                    {/* Header Kelompok */}
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-[200px] flex-1">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dot}`} />
                        <input
                          type="text"
                          value={grp.label}
                          onChange={(e) =>
                            updateComparisonGroup(grp.id, (g) => ({ ...g, label: e.target.value }))
                          }
                          className="font-extrabold text-sm text-slate-900 dark:text-white bg-transparent border-b border-transparent hover:border-slate-300 focus:border-indigo-500 focus:outline-none px-1 py-0.5 min-w-[180px]"
                        />
                        <select
                          value={grp.color}
                          onChange={(e) =>
                            updateComparisonGroup(grp.id, (g) => ({
                              ...g,
                              color: e.target.value as RackZoneColor,
                            }))
                          }
                          className="h-7 px-2 rounded-lg text-[11px] font-semibold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          {COLOR_OPTIONS.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveCompGroup(idx, -1)}
                          disabled={idx === 0}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          title="Geser ke atas"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveCompGroup(idx, 1)}
                          disabled={idx === comparisonGroups.length - 1}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          title="Geser ke bawah"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCompId(isExpanded && comparisonGroups.length > 3 ? null : grp.id)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {isExpanded ? 'Ringkas' : 'Atur'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCompGroup(grp.id)}
                          className="h-8 w-8 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                          title="Hapus kelompok"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-4 space-y-4">
                        {/* 1. Area Fisik WMS */}
                        <div>
                          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                            1. Area Fisik WMS yang Digabung
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {areasList.map((area) => {
                              const selected = (grp.wmsAreas || []).some(
                                (w) => normArea(w) === normArea(area.name)
                              );
                              const usedByOther = !selected
                                ? comparisonGroups.find(
                                    (og) =>
                                      og.id !== grp.id &&
                                      (og.wmsAreas || []).some((w) => normArea(w) === normArea(area.name))
                                  )
                                : undefined;

                              return (
                                <button
                                  key={area.id}
                                  type="button"
                                  onClick={() => handleToggleAreaInComp(grp.id, area.name)}
                                  title={
                                    usedByOther
                                      ? `Saat ini ada di "${usedByOther.label}" — klik untuk pindahkan ke sini`
                                      : `Klik untuk ${selected ? 'lepas' : 'masukkan'} Area ${area.name}`
                                  }
                                  className={`h-8 px-2.5 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    selected
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                  }`}
                                >
                                  {selected && <Check className="w-3 h-3" />}
                                  <span>{area.name}</span>
                                  {usedByOther && (
                                    <span className="text-[9.5px] opacity-60 font-normal">
                                      ({usedByOther.label.slice(0, 10)})
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* 2. Channel DealPOS Utama */}
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              2. Channel DealPOS yang Dijumlahkan (Angka DP)
                            </div>
                            <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                              {grp.dealposChannels.length > 0 ? grp.dealposChannels.join(' + ') : 'Fisik Saja (Tanpa DP)'}
                            </span>
                          </div>

                          {(
                            [
                              ['GUDANG', 'Gudang & Internal'],
                              ['ONLINE', 'Marketplace / Online'],
                              ['STORE', 'Store / Cabang'],
                              ['LAINNYA', 'Channel Lainnya'],
                            ] as const
                          ).map(([catKey, catTitle]) => {
                            const list = channelsByCategory[catKey];
                            if (!list || list.length === 0) return null;
                            return (
                              <div key={catKey} className="space-y-1">
                                <div className="text-[10px] font-bold uppercase text-slate-400">{catTitle}</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {list.map((ch) => {
                                    const active = grp.dealposChannels.includes(ch.code);
                                    return (
                                      <button
                                        key={ch.code}
                                        type="button"
                                        onClick={() => handleToggleChannelInComp(grp.id, ch.code, 'dealposChannels')}
                                        title={`${ch.label} (${ch.activeSkuCount.toLocaleString('id-ID')} SKU berstok)`}
                                        className={`h-7 px-2 rounded-lg text-[11px] font-mono font-bold border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                          active
                                            ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500'
                                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                                        }`}
                                      >
                                        <span>{ch.code}</span>
                                        {ch.activeSkuCount > 0 && (
                                          <span className={`text-[9.5px] ${active ? 'opacity-75' : 'text-slate-400'}`}>
                                            ·{ch.activeSkuCount}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}

                          {/* Input kode channel DealPOS manual bila ada kolom baru */}
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={customChannelInput[grp.id] || ''}
                              onChange={(e) =>
                                setCustomChannelInput((prev) => ({
                                  ...prev,
                                  [grp.id]: e.target.value.toUpperCase(),
                                }))
                              }
                              placeholder="Tambah kode channel manual (mis. WH2, BZR)..."
                              className="h-8 px-2.5 rounded-lg text-xs font-mono uppercase bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 w-64"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const code = (customChannelInput[grp.id] || '').trim().toUpperCase();
                                if (!code) return;
                                handleToggleChannelInComp(grp.id, code, 'dealposChannels');
                                setCustomChannelInput((prev) => ({ ...prev, [grp.id]: '' }));
                              }}
                              className="h-8 px-2.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              + Tambah
                            </button>
                          </div>
                        </div>

                        {/* 3. Opsi Lanjutan: Channel Cadangan & Area Default */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                              Channel Cadangan (jika utama = 0)
                            </label>
                            <input
                              type="text"
                              value={(grp.fallbackChannels || []).join(', ')}
                              onChange={(e) => {
                                const vals = e.target.value
                                  .split(/[,\s]+/)
                                  .map((s) => s.trim().toUpperCase())
                                  .filter(Boolean);
                                updateComparisonGroup(grp.id, (g) => ({ ...g, fallbackChannels: vals }));
                              }}
                              placeholder="Contoh: WH (opsional)"
                              className="w-full h-8 px-2.5 rounded-lg text-xs font-mono uppercase bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                              Area Default saat Fisik 0 & DP &gt; 0
                            </label>
                            <select
                              value={grp.fallbackAreaOnDpOnly || grp.wmsAreas[0] || ''}
                              onChange={(e) =>
                                updateComparisonGroup(grp.id, (g) => ({
                                  ...g,
                                  fallbackAreaOnDpOnly: e.target.value,
                                }))
                              }
                              className="w-full h-8 px-2.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                            >
                              <option value="">Otomatis (Area pertama)</option>
                              {areasList.map((a) => (
                                <option key={a.id} value={a.name}>
                                  {a.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Live Preview Komparasi SKU Nyata (0 Byte Egress) */}
            <div className="xl:col-span-4 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 h-fit shadow-2xs xl:sticky xl:top-3">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <GitCompare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Pratinjau Komparasi SKU Nyata
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Hasil perhitungan langsung dari draft aturan di samping.
                  </p>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={previewSkuQuery}
                  onChange={(e) => setPreviewSkuQuery(e.target.value)}
                  placeholder="Cari SKU atau nama produk..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              {previewSkuData?.group ? (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                    <div className="font-bold text-xs text-slate-900 dark:text-white leading-snug">
                      {previewSkuData.group.produk}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-[11px] font-mono text-slate-500">
                      <span>{previewSkuData.group.sku}</span>
                      <span>·</span>
                      <span>Size {previewSkuData.group.size}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {previewSkuData.group.comparisonBlocks.map((blk) => {
                      const cMeta = getColorMeta(blk.color);
                      return (
                        <div
                          key={blk.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                        >
                          <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                                {blk.label}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                {blk.channelsText}
                              </div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-md font-mono text-xs font-black border shrink-0 ${cMeta.badge}`}>
                              DP: {blk.channelsText === 'Fisik Saja' && blk.dp === 0 ? '—' : blk.dp}
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {blk.rows.map((r) => (
                              <div key={r.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-slate-700 dark:text-slate-200">{r.area}</span>
                                <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                                  {r.qty} pcs
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  SKU tidak ditemukan di katalog aktif.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ========================================================
          SUB-TAB 5: PRIORITAS PICKING MULTI-GEDUNG, ATP & STAGING
         ======================================================== */}
      {subTab === 'picking' && (() => {
        const strategies =
          draftConfig.pickingStrategies || getDefaultPickingStrategies(draftConfig.buildings);
        const activeStrategy: PickingChannelStrategy =
          strategies[selectedPickingChannel] || strategies.online;
        const channelOrder =
          draftConfig.pickingChannelPriorityOrder || DEFAULT_PICKING_CHANNEL_PRIORITY_ORDER;
        const ttlHours = Number(draftConfig.reservationTtlHours) || 24;
        const autoStagingEnabled = draftConfig.enableAutoStagingTransfer !== false;

        const updateChannelStrategy = (
          patch: Partial<PickingChannelStrategy>,
          toastMsg: string
        ) => {
          const nextStrategies = {
            ...strategies,
            [selectedPickingChannel]: {
              ...activeStrategy,
              ...patch,
            },
          };
          void commitConfigChange(
            { ...draftConfig, pickingStrategies: nextStrategies },
            toastMsg
          );
        };

        const moveStep = (index: number, dir: -1 | 1) => {
          const targetIdx = index + dir;
          if (targetIdx < 0 || targetIdx >= activeStrategy.steps.length) return;
          const nextSteps = [...activeStrategy.steps];
          const [moved] = nextSteps.splice(index, 1);
          nextSteps.splice(targetIdx, 0, moved);
          updateChannelStrategy(
            { steps: nextSteps },
            `Urutan prioritas ${activeStrategy.label} diperbarui.`
          );
        };

        const toggleStepEnabled = (stepId: string) => {
          const nextSteps = activeStrategy.steps.map((s) =>
            s.id === stepId ? { ...s, enabled: !s.enabled } : s
          );
          updateChannelStrategy(
            { steps: nextSteps },
            `Status sumber picking ${activeStrategy.label} diperbarui.`
          );
        };

        const moveChannelPriority = (index: number, dir: -1 | 1) => {
          const targetIdx = index + dir;
          if (targetIdx < 0 || targetIdx >= channelOrder.length) return;
          const nextOrder = [...channelOrder];
          const [moved] = nextOrder.splice(index, 1);
          nextOrder.splice(targetIdx, 0, moved);
          void commitConfigChange(
            { ...draftConfig, pickingChannelPriorityOrder: nextOrder },
            'Prioritas antar jalur berhasil diperbarui.'
          );
        };

        return (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            {/* Kiri: Strategi Lokasi Per Jalur (Opsi A — Per Gedung) */}
            <div className="xl:col-span-7 bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Strategi Lokasi Picking per Jalur (Per Gedung)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Atur urutan gedung, aturan OnProgress P1, pemisahan lembar picking per gedung, dan urutan rak.
                  </p>
                  <p className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 mt-1">
                    Tersinkron ke Online/Marketplace, Surat Jalan Store, Refill, Peminjaman, Manual Shipment/Retur, &amp; Tugas Picking.
                  </p>
                </div>
              </div>

              {/* Pilihan Jalur */}
              <div className="flex flex-wrap gap-1.5">
                {(['online', 'sj_store', 'peminjaman', 'manual_retur'] as PickingChannelId[]).map(
                  (chId) => {
                    const st = strategies[chId];
                    const isActive = selectedPickingChannel === chId;
                    return (
                      <button
                        key={chId}
                        type="button"
                        onClick={() => setSelectedPickingChannel(chId)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {st?.label || chId}
                      </button>
                    );
                  }
                )}
              </div>

              {/* Daftar Langkah Prioritas Gedung & Sumber */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  Urutan Sumber Lokasi — {activeStrategy.label}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {activeStrategy.steps.map((step, idx) => {
                    const isRepair = step.type === 'REPAIR';
                    const isStore = step.type === 'STORE';
                    return (
                      <div
                        key={step.id}
                        className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                          step.enabled
                            ? 'bg-white dark:bg-[#111722]'
                            : 'bg-slate-50/70 dark:bg-slate-900/40 opacity-65'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-slate-900 dark:text-white">
                                {step.label || step.buildingId || step.type}
                              </span>
                              {isRepair && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold">
                                  Alternatif Terakhir · Wajib QC
                                </span>
                              )}
                              {isStore && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-bold">
                                  Tarik Toko
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveStep(idx, -1)}
                            disabled={idx === 0}
                            title="Naikkan prioritas"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStep(idx, 1)}
                            disabled={idx === activeStrategy.steps.length - 1}
                            title="Turunkan prioritas"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStepEnabled(step.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                              step.enabled
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {step.enabled ? 'Aktif' : 'Nonaktif'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Opsi Tambahan Jalur */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeStrategy.includeOnProgressAsP1}
                    onChange={(e) =>
                      updateChannelStrategy(
                        { includeOnProgressAsP1: e.target.checked },
                        `Aturan OnProgress untuk ${activeStrategy.label} diperbarui.`
                      )
                    }
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      OnProgress ikut Prioritas 1 per Gedung
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      NEW/BIS diprioritaskan sejajar rak utama di gedung tempat lokasinya berada.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeStrategy.splitPickingByBuilding}
                    onChange={(e) =>
                      updateChannelStrategy(
                        { splitPickingByBuilding: e.target.checked },
                        `Split lembar picking per gedung untuk ${activeStrategy.label} diperbarui.`
                      )
                    }
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Split Tugas Picking per Gedung
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Pisahkan lembar/tugas picking antar gedung (termasuk -WH2 dan Blok F).
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeStrategy.splitBlokF}
                    onChange={(e) =>
                      updateChannelStrategy(
                        { splitBlokF: e.target.checked },
                        `Split Blok F (-BF) untuk ${activeStrategy.label} diperbarui.`
                      )
                    }
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Split Otomatis Blok F (-BF)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kirim item lokasi SHOPEE/TIKTOK/STUDIO ke tugas terpisah berkode -BF.
                    </div>
                  </div>
                </label>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                  <div className="text-xs font-bold text-slate-900 dark:text-white mb-1">
                    Urutan Rak di Area Sama
                  </div>
                  <select
                    value={activeStrategy.rackSortOrder}
                    onChange={(e) =>
                      updateChannelStrategy(
                        { rackSortOrder: e.target.value as PickingRackSortOrder },
                        `Urutan rak ${activeStrategy.label} diperbarui.`
                      )
                    }
                    className="w-full h-8 px-2 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value="RACK_ASC">Urutan Kode Rak (A001 → E100 / F001 → G100)</option>
                    <option value="QTY_DESC">Stok Terbanyak Terlebih Dahulu</option>
                    <option value="QTY_ASC">Stok Tersedikit (Habiskan Rak)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Kanan: Prioritas Antar Jalur, TTL Dipesan & Master Switch Staging */}
            <div className="xl:col-span-5 space-y-3">
              {/* Prioritas Antar Jalur */}
              <div className="bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Prioritas Antar Jalur Saat Request Bersamaan
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Menentukan jalur mana yang didahulukan jika stok bebas tersisa rebutan.
                  </p>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {channelOrder.map((chId, idx) => (
                    <div
                      key={chId}
                      className="px-3 py-2 flex items-center justify-between gap-2 bg-white dark:bg-[#111722]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] font-black inline-flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {strategies[chId]?.label || chId}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveChannelPriority(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveChannelPriority(idx, 1)}
                          disabled={idx === channelOrder.length - 1}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pengaman Dipesan (ATP) & Auto-Staging ONLINE / OFFLINE */}
              <div className="bg-white dark:bg-[#111722] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-2xs">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Kunci Dipesan (ATP) &amp; Auto-Staging
                  </h3>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Batas Waktu Kunci Dipesan (Auto-Expire)
                  </label>
                  <select
                    value={ttlHours}
                    onChange={(e) => {
                      const nextTtl = Math.max(1, Math.min(168, Number(e.target.value) || 24));
                      void commitConfigChange(
                        { ...draftConfig, reservationTtlHours: nextTtl },
                        `Batas waktu kunci Dipesan diatur ke ${nextTtl} jam.`
                      );
                    }}
                    className="w-full h-9 px-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value={6}>6 jam</option>
                    <option value={12}>12 jam</option>
                    <option value={24}>24 jam (Disarankan)</option>
                    <option value={48}>48 jam</option>
                    <option value={72}>72 jam</option>
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Kunci otomatis lepas jika tugas picking sudah selesai, batal, atau melewati batas jam ini (antisipasi #OUT manual).
                  </p>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoStagingEnabled}
                    onChange={(e) =>
                      void commitConfigChange(
                        { ...draftConfig, enableAutoStagingTransfer: e.target.checked },
                        e.target.checked
                          ? 'Auto-Transfer Staging (ONLINE / OFFLINE) diaktifkan.'
                          : 'Auto-Transfer Staging (ONLINE / OFFLINE) dinonaktifkan.'
                      )
                    }
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Auto-Transfer Staging (ONLINE / OFFLINE)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
                      Saat picker selesai #OUT: order Online otomatis masuk lokasi <strong className="font-mono">ONLINE</strong>, SJ Store masuk <strong className="font-mono">OFFLINE</strong>. Keluar otomatis saat Scan Packing / Handover / Pengecekan SJ Selesai dengan pengaman anti-minus. Lokasi Staging selalu berstatus <strong>Jangan Pick</strong> agar tidak memicu loop picking.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default InventoryAreaLocationSetupTab;
