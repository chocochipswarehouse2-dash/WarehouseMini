import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { NumberInput } from '../common/NumberInput';
import { compileLocationFilter } from '../../utils/locationFilterUtils';
import {
  Map as MapIcon,
  Plus,
  Trash2,
  RotateCw,
  Copy,
  Lock,
  Unlock,
  ZoomIn,
  ZoomOut,
  Flame,
  Eye,
  EyeOff,
  Search,
  Layers,
  Tag,
  MapPin,
  Sparkles,
  Grid,
  Printer,
  ListChecks,
  Sliders,
  X,
  AlertCircle,
  Pencil,
  Compass,
  Maximize2,
  Package,
  Footprints,
  Monitor,
  DoorOpen,
  Square,
} from 'lucide-react';

export interface WarehouseFloorSpec {
  L: number;
  W: number;
  H: number;
  fc?: string;
  ox?: number;
  oz?: number;
  ft?: string;
  fs?: number;
  lk?: number | boolean;
}

export interface WarehouseObjItem {
  id: number;
  type: string;
  floor: number;
  x: number;
  z: number;
  rot: number;
  y?: number;
  n: string;
  w: number;
  d: number;
  h: number;
  c: string;
  lv?: number;
  gid?: number;
  lk?: number | boolean;
  kl?: boolean;
  kw?: number;
  kd?: number;
  kh?: number;
  nx?: number;
  nz?: number;
  ny?: number;
  tg?: string;
  tc?: string;
  ds?: string;
  wmsCode?: string;
  mir?: boolean;
  dr?: number | boolean;
  s2?: number;
  hl?: number;
}

export interface Warehouse3DLayoutState {
  floors: WarehouseFloorSpec[];
  objs: WarehouseObjItem[];
  cur?: number;
  sel?: number | null;
  uid?: number;
  all?: boolean;
  walls?: boolean;
  cl?: boolean;
  snap?: number;
  ms?: number[];
  gid?: number;
  v2?: number;
  th?: string;
  mg?: boolean;
}

export interface RackSlotSummary {
  lokasi: string;
  area: string;
  currentQty: number;
  maxCapacity: number;
  fillPercent: number;
  skuCount: number;
  status: string;
}

interface Warehouse2DFloorplanEditorProps {
  layout: Warehouse3DLayoutState;
  rackSlotsMap: Record<string, RackSlotSummary>;
  heatmapActive: boolean;
  onToggleHeatmap: () => void;
  onChangeLayout: (nextLayout: Warehouse3DLayoutState) => void;
  onOpenPrintModal?: (lokasi: string) => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  floorLabels?: string[];
  buildingName?: string;
  buildingPrefixes?: string[];
  forceViewOnly?: boolean;
}

type BlueprintStatusBucket = 'ALL' | 'OVER' | 'WARN' | 'NORMAL' | 'LOW';
type AddableObjType =
  | 'zone'
  | 'shelf'
  | 'koli'
  | 'walkway'
  | 'qc_desk'
  | 'packing_area'
  | 'wall'
  | 'door'
  | 'stairs';

const FLOOR_LABELS: Record<number, string> = {
  0: 'Lt.1 Studio & Jahit',
  1: 'Lt.2 Rak C & D',
  2: 'Lt.3 Rak A & B',
  3: 'Lt.4 Kolian (R/V/Z)',
};

const AREA_PRESETS = [
  'Section A - DRESS',
  'Section B - BOTTOM',
  'Section C - TOP',
  'Section D - SALE',
  'Area Kolian R/V/Z',
  'Area Live / Studio',
  'Shopee & TikTok',
  'IGLive',
  'Office / Ruang Admin',
  'Ruang Meeting',
  'Studio Live / Konten',
  'Area Warehouse NEW',
  'Zona Inbound',
  'Meja QC & Sortir',
  'Peti / Packing',
  'Akses Jalan / Walkway',
];

const QUICK_COLOR_SWATCHES = [
  '#4f46e5',
  '#3b82f6',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#a855f7',
  '#ec4899',
  '#c9a26b',
  '#64748b',
];

const STORAGE_TYPES = new Set(['shelf', 'rack', 'koli', 'sewrack', 'shoerack']);
const ARCH_TYPES = new Set(['wall', 'door', 'window', 'stairs', 'room', 'bath', 'walkway', 'packing_area']);

const TYPE_LABEL_MAP: Record<string, string> = {
  shelf: 'Rak Bertingkat',
  rack: 'Rak Gantung',
  koli: 'Blok Koli',
  zone: 'Area / Zona',
  walkway: 'Akses Jalan / Walkway',
  qc_desk: 'Meja QC & Sortir',
  packing_area: 'Area Peti / Packing',
  table: 'Meja',
  chair: 'Kursi',
  sewing: 'Mesin Jahit',
  serger: 'Mesin Obras',
  sewrack: 'Rak Alat Jahit',
  shoerack: 'Rak Sepatu',
  stairs: 'Tangga',
  door: 'Pintu',
  wall: 'Dinding',
  window: 'Jendela',
  room: 'Ruangan',
  bath: 'Kamar Mandi',
  laptop: 'Laptop',
  printer: 'Printer',
  bench: 'Bangku',
};

export function expandWmsCodes2D(codeStr?: string): string[] {
  if (!codeStr) return [];
  const raw = String(codeStr).toUpperCase().trim();
  if (!raw) return [];
  const out: string[] = [];
  raw.split(/[,;\s]+/).forEach((part) => {
    if (!part) return;
    const m = part.match(/^([A-Z]+)(\d+)-([A-Z]+)?(\d+)$/);
    if (m) {
      const pref = m[1];
      const start = parseInt(m[2], 10);
      const end = parseInt(m[4], 10);
      const pad = m[2].length;
      if (!isNaN(start) && !isNaN(end) && end >= start && end - start <= 200) {
        for (let i = start; i <= end; i++) {
          out.push(pref + String(i).padStart(pad, '0'));
        }
        return;
      }
    }
    out.push(part);
  });
  return out;
}

interface ComputedObjBlueprintStats {
  codes: string[];
  curQty: number;
  maxCap: number;
  pct: number;
  bucket: Exclude<BlueprintStatusBucket, 'ALL'>;
  fillHex: string;
  softBgHex: string;
  strokeHex: string;
  barHex: string;
  textHex: string;
}

function getObjStats(
  o: WarehouseObjItem,
  rackSlotsMap: Record<string, RackSlotSummary>
): ComputedObjBlueprintStats | null {
  const codes = expandWmsCodes2D(o.wmsCode);
  if (codes.length === 0) return null;
  let curQty = 0;
  let maxCap = 0;
  for (const c of codes) {
    const sl = rackSlotsMap[c];
    if (sl) {
      curQty += Number(sl.currentQty) || 0;
      maxCap += Number(sl.maxCapacity) || 25;
    } else {
      maxCap += 25;
    }
  }
  const pct = maxCap > 0 ? Math.round((curQty / maxCap) * 100) : 0;

  if (pct > 100) {
    return {
      codes,
      curQty,
      maxCap,
      pct,
      bucket: 'OVER',
      fillHex: '#e11d48',
      softBgHex: '#fff1f2',
      strokeHex: '#e11d48',
      barHex: '#e11d48',
      textHex: '#9f1239',
    };
  }
  if (pct >= 80) {
    return {
      codes,
      curQty,
      maxCap,
      pct,
      bucket: 'WARN',
      fillHex: '#f59e0b',
      softBgHex: '#fffbeb',
      strokeHex: '#d97706',
      barHex: '#f59e0b',
      textHex: '#92400e',
    };
  }
  if (pct >= 10) {
    return {
      codes,
      curQty,
      maxCap,
      pct,
      bucket: 'NORMAL',
      fillHex: '#10b981',
      softBgHex: '#ecfdf5',
      strokeHex: '#059669',
      barHex: '#10b981',
      textHex: '#065f46',
    };
  }
  return {
    codes,
    curQty,
    maxCap,
    pct,
    bucket: 'LOW',
    fillHex: '#64748b',
    softBgHex: '#f8fafc',
    strokeHex: '#94a3b8',
    barHex: '#94a3b8',
    textHex: '#475569',
  };
}

export const Warehouse2DFloorplanEditor: React.FC<Warehouse2DFloorplanEditorProps> = ({
  layout,
  rackSlotsMap,
  heatmapActive,
  onToggleHeatmap,
  onChangeLayout,
  onOpenPrintModal,
  onNotify,
  floorLabels,
  buildingName,
  buildingPrefixes,
  forceViewOnly = false,
}) => {
  const getFloorLabel = useCallback(
    (idx: number) => floorLabels?.[idx] || FLOOR_LABELS[idx] || `Lantai ${idx + 1}`,
    [floorLabels]
  );

  const [activeFloorIdx, setActiveFloorIdx] = useState<number>(() => {
    const cur = Number(layout.cur ?? 2);
    return cur >= 0 && cur < (layout.floors?.length || 1) ? cur : 0;
  });
  const [interactionMode, setInteractionMode] = useState<'VIEW' | 'EDIT'>('VIEW');
  useEffect(() => {
    if (forceViewOnly && interactionMode !== 'VIEW') {
      setInteractionMode('VIEW');
    }
  }, [forceViewOnly, interactionMode]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [rightTab, setRightTab] = useState<'INSPECTOR' | 'BULK_TABLE'>('INSPECTOR');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [snapStep, setSnapStep] = useState<number>(() => Number(layout.snap ?? 0.05) || 0.05);
  const [showFurniture, setShowFurniture] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [canvasSearch, setCanvasSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<BlueprintStatusBucket>('ALL');
  const [bulkSearch, setBulkSearch] = useState<string>('');
  const [bulkFilter, setBulkFilter] = useState<'ALL' | 'RACKS' | 'ZONES' | 'UNMAPPED'>('ALL');
  const [mobileSheetObjId, setMobileSheetObjId] = useState<number | null>(null);

  // Bulk sequential numbering form (for multi-selected racks)
  const [seqPrefix, setSeqPrefix] = useState<string>('A');
  const [seqStart, setSeqStart] = useState<number>(1);
  const [seqSlotsPerRack, setSeqSlotsPerRack] = useState<number>(5);
  const [seqPad, setSeqPad] = useState<number>(3);
  const [bulkAreaLabel, setBulkAreaLabel] = useState<string>('');

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStateRef = useRef<
    | {
        kind: 'OBJ';
        pointerId: number;
        startClientX: number;
        startClientY: number;
        startMeterX: number;
        startMeterZ: number;
        moved: boolean;
        items: Array<{ id: number; startX: number; startZ: number }>;
      }
    | {
        kind: 'PAN';
        pointerId: number;
        startClientX: number;
        startClientY: number;
        startPanX: number;
        startPanZ: number;
        scalePerPx: number;
        moved: boolean;
      }
    | null
  >(null);

  // Clamp floor index when layout changes externally
  useEffect(() => {
    const floorLen = layout.floors?.length || 1;
    if (activeFloorIdx >= floorLen) {
      setActiveFloorIdx(Math.max(0, floorLen - 1));
    }
  }, [layout.floors?.length, activeFloorIdx]);

  // Reset selection & pan when switching active building
  useEffect(() => {
    setSelectedIds([]);
    setMobileSheetObjId(null);
    setPan({ x: 0, z: 0 });
    const cur = Number(layout.cur ?? 0);
    const floorLen = layout.floors?.length || 1;
    setActiveFloorIdx(cur >= 0 && cur < floorLen ? cur : 0);
  }, [buildingName]);

  const currentFloor: WarehouseFloorSpec = useMemo(() => {
    return (
      layout.floors?.[activeFloorIdx] || {
        L: 15,
        W: 4,
        H: 4,
        fc: '#bdb8b0',
      }
    );
  }, [layout.floors, activeFloorIdx]);

  // All objects on active floor
  const floorObjs = useMemo(() => {
    return (layout.objs || []).filter((o) => o.floor === activeFloorIdx);
  }, [layout.objs, activeFloorIdx]);

  // Map from id -> object
  const objById = useMemo(() => {
    const m = new Map<number, WarehouseObjItem>();
    for (const o of layout.objs || []) {
      m.set(o.id, o);
    }
    return m;
  }, [layout.objs]);

  // Precompute stats map per object on current floor (O(N))
  const objStatsMap = useMemo(() => {
    const map = new Map<number, ComputedObjBlueprintStats>();
    for (const o of floorObjs) {
      if (STORAGE_TYPES.has(o.type) || o.type === 'zone') {
        const st = getObjStats(o, rackSlotsMap);
        if (st) map.set(o.id, st);
      }
    }
    return map;
  }, [floorObjs, rackSlotsMap]);

  // Smart search matcher for blueprint canvas (supports ranges like A001-005, blocks like B, C, or text)
  const searchMatcher = useMemo(() => {
    const raw = canvasSearch.trim();
    if (!raw) return null;
    const locFilter = compileLocationFilter(raw, []);
    const upper = raw.toUpperCase();
    return { locFilter, upper };
  }, [canvasSearch]);

  const matchedSearchObjIds = useMemo(() => {
    if (!searchMatcher) return null;
    const set = new Set<number>();
    for (const o of floorObjs) {
      const st = objStatsMap.get(o.id);
      if (st && searchMatcher.locFilter.isActive) {
        if (st.codes.some((c) => searchMatcher.locFilter.matches(c))) {
          set.add(o.id);
          continue;
        }
      }
      const hay = `${o.wmsCode || ''} ${o.tg || ''} ${o.n || ''}`.toUpperCase();
      if (hay.includes(searchMatcher.upper)) {
        set.add(o.id);
      }
    }
    return set;
  }, [floorObjs, objStatsMap, searchMatcher]);

  // Detect overlapping items sharing same (x,z) spot on active floor
  const stackMapBySpot = useMemo(() => {
    const groups = new Map<string, WarehouseObjItem[]>();
    for (const o of floorObjs) {
      if (!STORAGE_TYPES.has(o.type) && o.type !== 'zone') continue;
      const key = `${o.type === 'zone' ? 'z' : 's'}:${Math.round(o.x * 10)}:${Math.round(o.z * 10)}`;
      const list = groups.get(key) || [];
      list.push(o);
      groups.set(key, list);
    }
    return groups;
  }, [floorObjs]);

  const getStackForObj = useCallback(
    (o: WarehouseObjItem): WarehouseObjItem[] => {
      const key = `${o.type === 'zone' ? 'z' : 's'}:${Math.round(o.x * 10)}:${Math.round(o.z * 10)}`;
      return stackMapBySpot.get(key) || [o];
    },
    [stackMapBySpot]
  );

  // Split floor objects into visual layers for crisp SVG z-order
  const layeredFloorObjs = useMemo(() => {
    const zones: WarehouseObjItem[] = [];
    const arch: WarehouseObjItem[] = [];
    const furniture: WarehouseObjItem[] = [];
    const storage: WarehouseObjItem[] = [];

    for (const o of floorObjs) {
      if (o.type === 'zone') zones.push(o);
      else if (ARCH_TYPES.has(o.type)) arch.push(o);
      else if (STORAGE_TYPES.has(o.type)) storage.push(o);
      else furniture.push(o);
    }
    return { zones, arch, furniture, storage };
  }, [floorObjs]);

  const primarySelectedObj = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    return objById.get(selectedIds[0]) || null;
  }, [selectedIds, objById]);

  const primarySelectedStats = useMemo(() => {
    if (!primarySelectedObj) return null;
    return objStatsMap.get(primarySelectedObj.id) || getObjStats(primarySelectedObj, rackSlotsMap);
  }, [primarySelectedObj, objStatsMap, rackSlotsMap]);

  const mobileSheetObj = useMemo(() => {
    if (mobileSheetObjId == null) return null;
    return objById.get(mobileSheetObjId) || null;
  }, [mobileSheetObjId, objById]);

  const mobileSheetStats = useMemo(() => {
    if (!mobileSheetObj) return null;
    return objStatsMap.get(mobileSheetObj.id) || getObjStats(mobileSheetObj, rackSlotsMap);
  }, [mobileSheetObj, objStatsMap, rackSlotsMap]);

  const floorStats = useMemo(() => {
    let racks = 0;
    let zones = 0;
    let unmappedRacks = 0;
    let overCount = 0;
    let warnCount = 0;
    let normalCount = 0;
    let lowCount = 0;
    for (const o of floorObjs) {
      if (o.type === 'zone') {
        zones++;
      } else if (STORAGE_TYPES.has(o.type)) {
        racks++;
        const st = objStatsMap.get(o.id);
        if (!o.wmsCode || !o.wmsCode.trim()) {
          unmappedRacks++;
        } else if (st) {
          if (st.bucket === 'OVER') overCount++;
          else if (st.bucket === 'WARN') warnCount++;
          else if (st.bucket === 'NORMAL') normalCount++;
          else lowCount++;
        }
      }
    }
    return { racks, zones, unmappedRacks, overCount, warnCount, normalCount, lowCount };
  }, [floorObjs, objStatsMap]);

  const handleSelectFloor = useCallback(
    (idx: number) => {
      setActiveFloorIdx(idx);
      setSelectedIds([]);
      setMobileSheetObjId(null);
      setPan({ x: 0, z: 0 });
      setZoom(1);
      onChangeLayout({
        ...layout,
        cur: idx,
      });
    },
    [layout, onChangeLayout]
  );

  const updateObjects = useCallback(
    (updater: (objs: WarehouseObjItem[]) => WarehouseObjItem[], nextPartial?: Partial<Warehouse3DLayoutState>) => {
      const nextObjs = updater(layout.objs || []);
      onChangeLayout({
        ...layout,
        ...nextPartial,
        objs: nextObjs,
      });
    },
    [layout, onChangeLayout]
  );

  const handlePatchObj = useCallback(
    (id: number, patch: Partial<WarehouseObjItem>) => {
      updateObjects((objs) => objs.map((o) => (o.id === id ? { ...o, ...patch } : o)));
    },
    [updateObjects]
  );

  const handleAddObject = useCallback(
    (type: AddableObjType) => {
      const nextUid = Math.max(
        Number(layout.uid || 1),
        ...(layout.objs || []).map((o) => o.id + 1)
      );
      const defaults: Record<AddableObjType, Partial<WarehouseObjItem>> = {
        zone: {
          n: 'Area Baru',
          tg: 'Zona Baru',
          w: 3.2,
          d: 1.6,
          h: 0.02,
          c: '#4f46e5',
          tc: '#4f46e5',
          wmsCode: '',
        },
        shelf: {
          n: 'Rak Bertingkat',
          tg: '',
          w: 1.2,
          d: 0.55,
          h: 2.2,
          c: '#c9a26b',
          lv: 5,
          wmsCode: '',
        },
        koli: {
          n: 'Koli Baju',
          tg: '',
          w: 0.9,
          d: 1.2,
          h: 1.2,
          c: '#0ea5e9',
          kw: 0.3,
          kd: 0.4,
          kh: 0.3,
          nx: 3,
          nz: 3,
          ny: 4,
          wmsCode: '',
        },
        walkway: {
          n: 'Akses Jalan / Walkway',
          tg: 'Akses Jalan / Walkway',
          w: 4.5,
          d: 1.0,
          h: 0.02,
          c: '#cbd5e1',
        },
        qc_desk: {
          n: 'Meja QC & Sortir / Admin',
          tg: 'Meja QC & Sortir',
          w: 2.2,
          d: 0.85,
          h: 0.78,
          c: '#64748b',
        },
        packing_area: {
          n: 'Peti / Packing',
          tg: 'Peti / Packing',
          w: 2.6,
          d: 1.6,
          h: 0.8,
          c: '#94a3b8',
        },
        wall: {
          n: 'Dinding Partisi',
          tg: '',
          w: 3.0,
          d: 0.14,
          h: 2.6,
          c: '#475569',
        },
        door: {
          n: 'Pintu Utama',
          tg: 'Pintu Utama',
          w: 0.95,
          d: 0.14,
          h: 2.1,
          c: '#7a5230',
        },
        stairs: {
          n: 'Tangga',
          tg: 'Tangga',
          w: 1.2,
          d: 2.2,
          h: 4.0,
          c: '#94a3b8',
        },
      };
      const offsetCount = floorObjs.filter((o) => o.type === type).length % 5;
      const newObj: WarehouseObjItem = {
        id: nextUid,
        type,
        floor: activeFloorIdx,
        x: Number((pan.x + (offsetCount - 2) * 0.5).toFixed(2)),
        z: Number(pan.z.toFixed(2)),
        rot: 0,
        y: 0,
        ...(defaults[type] as any),
      };
      setInteractionMode('EDIT');
      updateObjects((objs) => [...objs, newObj], { uid: nextUid + 1, cur: activeFloorIdx });
      setSelectedIds([newObj.id]);
      setRightTab('INSPECTOR');
      onNotify?.(
        `Menambahkan ${TYPE_LABEL_MAP[type] || type} di Lantai ${activeFloorIdx + 1} (otomatis sinkron ke 3D).`,
        'success'
      );
    },
    [layout.uid, layout.objs, floorObjs, activeFloorIdx, pan.x, pan.z, updateObjects, onNotify]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    let nextUid = Math.max(
      Number(layout.uid || 1),
      ...(layout.objs || []).map((o) => o.id + 1)
    );
    const created: WarehouseObjItem[] = [];
    for (const id of selectedIds) {
      const src = objById.get(id);
      if (!src) continue;
      const clone: WarehouseObjItem = {
        ...src,
        id: nextUid++,
        x: Number((src.x + 0.5).toFixed(3)),
        z: Number((src.z + 0.5).toFixed(3)),
      };
      delete clone.lk;
      delete clone.gid;
      created.push(clone);
    }
    if (created.length > 0) {
      updateObjects((objs) => [...objs, ...created], { uid: nextUid });
      setSelectedIds(created.map((c) => c.id));
    }
  }, [selectedIds, layout.uid, layout.objs, objById, updateObjects]);

  const handleRotateSelected = useCallback(() => {
    const selectedSet = new Set(selectedIds);
    updateObjects((objs) =>
      objs.map((o) =>
        selectedSet.has(o.id) && !o.lk
          ? { ...o, rot: ((Number(o.rot) || 0) + 90) % 360 }
          : o
      )
    );
  }, [selectedIds, updateObjects]);

  const handleToggleLockSelected = useCallback(
    (forceLock?: boolean) => {
      const selectedSet = new Set(selectedIds);
      const selectedList = selectedIds
        .map((id) => objById.get(id))
        .filter((x): x is WarehouseObjItem => Boolean(x));
      if (selectedList.length === 0) return;
      const shouldLock =
        typeof forceLock === 'boolean' ? forceLock : !selectedList.every((o) => Boolean(o.lk));
      updateObjects((objs) =>
        objs.map((o) => {
          if (!selectedSet.has(o.id)) return o;
          if (shouldLock) return { ...o, lk: 1 };
          const copy = { ...o };
          delete copy.lk;
          return copy;
        })
      );
    },
    [selectedIds, objById, updateObjects]
  );

  const handleDeleteSelected = useCallback(() => {
    const selectedSet = new Set(selectedIds);
    const deletable = selectedIds.filter((id) => {
      const o = objById.get(id);
      return o && !o.lk;
    });
    if (deletable.length === 0) {
      onNotify?.('Aset terkunci. Buka kunci terlebih dahulu untuk menghapus.', 'warning');
      return;
    }
    updateObjects((objs) => objs.filter((o) => !(selectedSet.has(o.id) && !o.lk)));
    setSelectedIds((prev) => prev.filter((id) => !deletable.includes(id)));
  }, [selectedIds, objById, updateObjects, onNotify]);

  const handleApplySequentialCodes = useCallback(() => {
    if (selectedIds.length === 0) return;
    const prefixClean = seqPrefix.trim().toUpperCase() || 'A';
    const padLen = Math.max(1, Math.min(5, seqPad || 3));
    const step = Math.max(1, seqSlotsPerRack || 1);
    let cursor = Math.max(1, seqStart || 1);

    const sorted = selectedIds
      .map((id) => objById.get(id))
      .filter((x): x is WarehouseObjItem => Boolean(x))
      .sort((a, b) => {
        if (Math.abs(a.z - b.z) > 0.35) return a.z - b.z;
        return a.x - b.x;
      });

    const codeById = new Map<number, string>();
    for (const o of sorted) {
      const startStr = prefixClean + String(cursor).padStart(padLen, '0');
      if (step === 1) {
        codeById.set(o.id, startStr);
      } else {
        const endStr = prefixClean + String(cursor + step - 1).padStart(padLen, '0');
        codeById.set(o.id, `${startStr}-${endStr}`);
      }
      cursor += step;
    }

    updateObjects((objs) =>
      objs.map((o) => {
        const newCode = codeById.get(o.id);
        if (!newCode) return o;
        return {
          ...o,
          wmsCode: newCode,
          ...(bulkAreaLabel.trim() ? { tg: bulkAreaLabel.trim() } : {}),
        };
      })
    );

    onNotify?.(
      `Kode lokasi berurutan berhasil diterapkan ke ${sorted.length} objek terpilih.`,
      'success'
    );
  }, [selectedIds, seqPrefix, seqStart, seqSlotsPerRack, seqPad, bulkAreaLabel, objById, updateObjects, onNotify]);

  const handleApplyBulkAreaLabel = useCallback(() => {
    if (selectedIds.length === 0 || !bulkAreaLabel.trim()) return;
    const setIds = new Set(selectedIds);
    updateObjects((objs) =>
      objs.map((o) => (setIds.has(o.id) ? { ...o, tg: bulkAreaLabel.trim() } : o))
    );
    onNotify?.(`Label area "${bulkAreaLabel.trim()}" diterapkan ke ${selectedIds.length} objek.`, 'success');
  }, [selectedIds, bulkAreaLabel, updateObjects, onNotify]);

  // SVG ViewBox calculation in meters with generous margin + smooth panning
  const padX = 1.6;
  const padZ = 1.4;
  const baseW = Math.max(5, currentFloor.L) + padX * 2;
  const baseH = Math.max(3.6, currentFloor.W) + padZ * 2;
  const vbWidth = baseW / zoom;
  const vbHeight = baseH / zoom;
  const vbX = pan.x - vbWidth / 2;
  const vbY = pan.z - vbHeight / 2;

  const clientToMeters = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0, scale: 1 };
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, z: 0, scale: 1 };
    const vb = svg.viewBox.baseVal;
    const scale = Math.min(rect.width / vb.width, rect.height / vb.height);
    const renderedW = vb.width * scale;
    const renderedH = vb.height * scale;
    const offsetX = rect.left + (rect.width - renderedW) / 2;
    const offsetY = rect.top + (rect.height - renderedH) / 2;
    return {
      x: vb.x + (clientX - offsetX) / scale,
      z: vb.y + (clientY - offsetY) / scale,
      scale,
    };
  }, []);

  const handleStartCanvasPan = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const m = clientToMeters(e.clientX, e.clientY);
      dragStateRef.current = {
        kind: 'PAN',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanZ: pan.z,
        scalePerPx: m.scale > 0 ? 1 / m.scale : 0.02,
        moved: false,
      };
      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {}
    },
    [clientToMeters, pan.x, pan.z]
  );

  const handlePointerDownObj = useCallback(
    (e: React.PointerEvent, obj: WarehouseObjItem) => {
      e.stopPropagation();

      // In VIEW mode: safe inspection (no accidental rack moving)
      if (interactionMode === 'VIEW') {
        setSelectedIds([obj.id]);
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          setMobileSheetObjId(obj.id);
        }
        return;
      }

      const isMultiKey = e.shiftKey || e.ctrlKey || e.metaKey;
      let nextSelection = selectedIds;
      if (isMultiKey) {
        nextSelection = selectedIds.includes(obj.id)
          ? selectedIds.filter((id) => id !== obj.id)
          : [...selectedIds, obj.id];
        setSelectedIds(nextSelection);
        return;
      }

      if (!selectedIds.includes(obj.id)) {
        nextSelection = [obj.id];
        setSelectedIds(nextSelection);
      }

      const draggableItems = nextSelection
        .map((id) => objById.get(id))
        .filter((o): o is WarehouseObjItem => Boolean(o && !o.lk));

      if (draggableItems.length === 0) return;

      const m = clientToMeters(e.clientX, e.clientY);
      dragStateRef.current = {
        kind: 'OBJ',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startMeterX: m.x,
        startMeterZ: m.z,
        moved: false,
        items: draggableItems.map((it) => ({ id: it.id, startX: it.x, startZ: it.z })),
      };
      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {}
    },
    [interactionMode, selectedIds, objById, clientToMeters]
  );

  const handleSvgPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      if (!ds.moved && Math.hypot(e.clientX - ds.startClientX, e.clientY - ds.startClientY) < 4) {
        return;
      }
      ds.moved = true;

      if (ds.kind === 'PAN') {
        const dxPx = e.clientX - ds.startClientX;
        const dyPx = e.clientY - ds.startClientY;
        const limitX = currentFloor.L * 0.7;
        const limitZ = currentFloor.W * 0.85;
        setPan({
          x: Math.max(-limitX, Math.min(limitX, ds.startPanX - dxPx * ds.scalePerPx)),
          z: Math.max(-limitZ, Math.min(limitZ, ds.startPanZ - dyPx * ds.scalePerPx)),
        });
        return;
      }

      const m = clientToMeters(e.clientX, e.clientY);
      const snap = (v: number) => (snapStep > 0 ? Math.round(v / snapStep) * snapStep : v);
      const rawDx = m.x - ds.startMeterX;
      const rawDz = m.z - ds.startMeterZ;
      const maxLimX = currentFloor.L / 2 + 2;
      const maxLimZ = currentFloor.W / 2 + 2;

      const itemPosMap = new Map<number, { x: number; z: number }>();
      for (const it of ds.items) {
        const nx = Math.max(-maxLimX, Math.min(maxLimX, snap(it.startX + rawDx)));
        const nz = Math.max(-maxLimZ, Math.min(maxLimZ, snap(it.startZ + rawDz)));
        itemPosMap.set(it.id, { x: Number(nx.toFixed(3)), z: Number(nz.toFixed(3)) });
      }

      updateObjects((objs) =>
        objs.map((o) => {
          const p = itemPosMap.get(o.id);
          return p ? { ...o, x: p.x, z: p.z } : o;
        })
      );
    },
    [clientToMeters, snapStep, currentFloor.L, currentFloor.W, updateObjects]
  );

  const handleSvgPointerUp = useCallback(() => {
    const ds = dragStateRef.current;
    if (ds && ds.kind === 'PAN' && !ds.moved) {
      setSelectedIds([]);
    }
    dragStateRef.current = null;
  }, []);

  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, z: 0 });
  }, []);

  // Bulk list for Right Tab 2
  const bulkFilteredObjs = useMemo(() => {
    const q = bulkSearch.trim().toUpperCase();
    return floorObjs
      .filter((o) => {
        if (ARCH_TYPES.has(o.type) && o.type !== 'room' && o.type !== 'packing_area' && o.type !== 'walkway') {
          return false;
        }
        if (bulkFilter === 'RACKS' && !STORAGE_TYPES.has(o.type)) return false;
        if (bulkFilter === 'ZONES' && o.type !== 'zone') return false;
        if (bulkFilter === 'UNMAPPED' && !(STORAGE_TYPES.has(o.type) && !o.wmsCode)) return false;
        if (q) {
          const hay = `${o.wmsCode || ''} ${o.tg || ''} ${o.n || ''} ${o.type}`.toUpperCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.type === 'zone' && b.type !== 'zone') return -1;
        if (a.type !== 'zone' && b.type === 'zone') return 1;
        return (a.wmsCode || a.tg || a.n).localeCompare(b.wmsCode || b.tg || b.n, undefined, {
          numeric: true,
        });
      });
  }, [floorObjs, bulkSearch, bulkFilter]);

  const activeStack = useMemo(() => {
    if (!primarySelectedObj) return [];
    return getStackForObj(primarySelectedObj);
  }, [primarySelectedObj, getStackForObj]);

  // Meter grid ticks
  const gridTicks = useMemo(() => {
    const xs: number[] = [];
    const zs: number[] = [];
    const halfL = Math.ceil(currentFloor.L / 2);
    const halfW = Math.ceil(currentFloor.W / 2);
    for (let x = -halfL; x <= halfL; x++) xs.push(x);
    for (let z = -halfW; z <= halfW; z++) zs.push(z);
    return { xs, zs };
  }, [currentFloor.L, currentFloor.W]);

  const renderSvgObj = (o: WarehouseObjItem) => {
    const isSelected = selectedIds.includes(o.id);
    const isZone = o.type === 'zone';
    const isStorage = STORAGE_TYPES.has(o.type);
    const stats = objStatsMap.get(o.id) || null;
    const stack = isStorage ? getStackForObj(o) : [o];
    const hasStack = stack.length > 1;
    const isTopOfStack =
      !hasStack ||
      stack[stack.length - 1].id === o.id ||
      (stack.some((s) => selectedIds.includes(s.id)) &&
        (isSelected ||
          (!selectedIds.some((id) => stack.some((s) => s.id === id)) &&
            stack[stack.length - 1].id === o.id)));
    if (hasStack && !isTopOfStack && !isSelected) return null;

    // Search & Status filter dimming
    const matchesSearch = !matchedSearchObjIds || matchedSearchObjIds.has(o.id);
    const matchesStatus =
      statusFilter === 'ALL' || !isStorage || (stats ? stats.bucket === statusFilter : false);
    const isHighlighted = Boolean(matchedSearchObjIds && matchedSearchObjIds.has(o.id));
    const dimOpacity = !matchesSearch || !matchesStatus ? 0.2 : 1;

    const rotDeg = -(Number(o.rot) || 0);
    const w = Math.max(0.15, Number(o.w) || 0.5);
    const d = Math.max(0.12, Number(o.d) || 0.4);
    const cursorClass =
      interactionMode === 'VIEW'
        ? 'cursor-pointer'
        : o.lk
        ? 'cursor-pointer'
        : 'cursor-grab active:cursor-grabbing';

    // 1. ARCHITECTURAL TOP-DOWN SYMBOLS
    if (o.type === 'walkway') {
      return (
        <g
          key={o.id}
          transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
          opacity={dimOpacity}
          onPointerDown={(e) => handlePointerDownObj(e, o)}
          className={cursorClass}
        >
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            rx={0.08}
            fill="#e2e8f0"
            fillOpacity={0.55}
            stroke={isSelected ? '#4f46e5' : '#94a3b8'}
            strokeWidth={isSelected ? 0.05 : 0.025}
            strokeDasharray="0.18 0.12"
          />
          {showLabels && (
            <text
              x={0}
              y={0.03}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={Math.min(0.2, d * 0.28)}
              fontWeight={700}
              fill="#475569"
              className="pointer-events-none select-none dark:fill-slate-300"
            >
              {o.tg || o.n || 'Akses Jalan / Walkway'}
            </text>
          )}
        </g>
      );
    }

    if (o.type === 'packing_area') {
      return (
        <g
          key={o.id}
          transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
          opacity={dimOpacity}
          onPointerDown={(e) => handlePointerDownObj(e, o)}
          className={cursorClass}
        >
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            rx={0.08}
            fill="#e2e8f0"
            fillOpacity={0.45}
            stroke={isSelected ? '#4f46e5' : '#64748b'}
            strokeWidth={isSelected ? 0.05 : 0.03}
            strokeDasharray="0.16 0.1"
          />
          {/* Subtle top-down packing table + boxes */}
          <rect
            x={-w * 0.36}
            y={-d * 0.24}
            width={w * 0.42}
            height={d * 0.48}
            rx={0.04}
            fill="#cbd5e1"
            stroke="#64748b"
            strokeWidth={0.02}
          />
          <rect
            x={w * 0.14}
            y={-d * 0.22}
            width={Math.min(0.4, w * 0.22)}
            height={Math.min(0.36, d * 0.36)}
            rx={0.03}
            fill="#d6b47e"
            stroke="#856537"
            strokeWidth={0.02}
          />
          {showLabels && (
            <g transform={`rotate(${-rotDeg})`}>
              <text
                x={0}
                y={0.03}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={0.2}
                fontWeight={800}
                fill="#1e293b"
                className="pointer-events-none select-none dark:fill-slate-100"
                style={{ paintOrder: 'stroke', stroke: 'rgba(255,255,255,0.85)', strokeWidth: 0.04 }}
              >
                {o.tg || o.n || 'Peti / Packing'}
              </text>
            </g>
          )}
        </g>
      );
    }

    if (o.type === 'qc_desk') {
      return (
        <g
          key={o.id}
          transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
          opacity={dimOpacity}
          onPointerDown={(e) => handlePointerDownObj(e, o)}
          className={cursorClass}
        >
          {/* Desk surface */}
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            rx={0.05}
            fill="#f1f5f9"
            stroke={isSelected ? '#4f46e5' : '#475569'}
            strokeWidth={isSelected ? 0.05 : 0.03}
          />
          {/* Monitors */}
          <rect x={-w * 0.32} y={-d * 0.26} width={w * 0.22} height={d * 0.18} rx={0.02} fill="#334155" />
          <rect x={w * 0.1} y={-d * 0.26} width={w * 0.22} height={d * 0.18} rx={0.02} fill="#334155" />
          {/* Chairs behind desk */}
          <circle cx={-w * 0.21} cy={d / 2 + 0.16} r={0.14} fill="#64748b" opacity={0.75} />
          <circle cx={w * 0.21} cy={d / 2 + 0.16} r={0.14} fill="#64748b" opacity={0.75} />
          {showLabels && (
            <g transform={`rotate(${-rotDeg})`}>
              <text
                x={0}
                y={0.06}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={0.17}
                fontWeight={800}
                fill="#0f172a"
                className="pointer-events-none select-none"
                style={{ paintOrder: 'stroke', stroke: 'rgba(255,255,255,0.9)', strokeWidth: 0.035 }}
              >
                {o.tg || o.n || 'Meja QC & Sortir'}
              </text>
            </g>
          )}
        </g>
      );
    }

    if (o.type === 'stairs') {
      const steps = Math.max(4, Math.min(10, Math.round(d / 0.28)));
      return (
        <g
          key={o.id}
          transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
          opacity={dimOpacity}
          onPointerDown={(e) => handlePointerDownObj(e, o)}
          className={cursorClass}
        >
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            rx={0.04}
            fill="#f1f5f9"
            stroke={isSelected ? '#4f46e5' : '#475569'}
            strokeWidth={isSelected ? 0.05 : 0.03}
          />
          {Array.from({ length: steps - 1 }).map((_, idx) => {
            const sy = -d / 2 + ((idx + 1) * d) / steps;
            return (
              <line
                key={idx}
                x1={-w / 2 + 0.04}
                y1={sy}
                x2={w / 2 - 0.04}
                y2={sy}
                stroke="#64748b"
                strokeWidth={0.02}
              />
            );
          })}
          {/* Direction arrow */}
          <line x1={0} y1={d * 0.3} x2={0} y2={-d * 0.3} stroke="#334155" strokeWidth={0.03} />
          <polyline
            points={`${-0.12},${-d * 0.18} 0,${-d * 0.3} ${0.12},${-d * 0.18}`}
            fill="none"
            stroke="#334155"
            strokeWidth={0.03}
          />
          {showLabels && (
            <g transform={`rotate(${-rotDeg})`}>
              <text
                x={0}
                y={0.02}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={0.16}
                fontWeight={800}
                fill="#0f172a"
                style={{ paintOrder: 'stroke', stroke: 'rgba(255,255,255,0.9)', strokeWidth: 0.04 }}
              >
                {o.tg || 'Tangga'}
              </text>
            </g>
          )}
        </g>
      );
    }

    if (o.type === 'door') {
      const rArc = Math.min(w, 0.9);
      return (
        <g
          key={o.id}
          transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
          opacity={dimOpacity}
          onPointerDown={(e) => handlePointerDownObj(e, o)}
          className={cursorClass}
        >
          {/* Doorway opening */}
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            fill="#ffffff"
            stroke={isSelected ? '#4f46e5' : '#334155'}
            strokeWidth={0.03}
          />
          {/* Swing leaf & quarter-circle arc */}
          <line x1={-w / 2} y1={0} x2={-w / 2} y2={rArc} stroke="#475569" strokeWidth={0.035} />
          <path
            d={`M ${-w / 2} ${rArc} A ${rArc} ${rArc} 0 0 0 ${-w / 2 + rArc} 0`}
            fill="none"
            stroke="#64748b"
            strokeWidth={0.02}
            strokeDasharray="0.08 0.06"
          />
        </g>
      );
    }

    if (o.type === 'wall') {
      return (
        <g
          key={o.id}
          transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
          opacity={dimOpacity}
          onPointerDown={(e) => handlePointerDownObj(e, o)}
          className={cursorClass}
        >
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            rx={0.02}
            fill="#334155"
            stroke={isSelected ? '#6366f1' : '#1e293b'}
            strokeWidth={isSelected ? 0.05 : 0.02}
          />
        </g>
      );
    }

    // 2. STORAGE RACKS & KOLI — BLUEPRINT ARCHITECTURAL CARD WITH EMBEDDED PROGRESS BAR
    if (isStorage) {
      const useBlueprintCard = heatmapActive && Boolean(stats);
      const cardFill = useBlueprintCard && stats
        ? stats.softBgHex
        : o.wmsCode
        ? '#ffffff'
        : '#f1f5f9';
      const cardStroke = isSelected
        ? '#4f46e5'
        : isHighlighted
        ? '#4f46e5'
        : useBlueprintCard && stats
        ? stats.strokeHex
        : o.wmsCode
        ? '#475569'
        : '#94a3b8';
      const strokeW = isSelected || isHighlighted ? 0.065 : 0.032;

      const labelCode = o.wmsCode || o.tg || `#${o.id}`;
      // Visual card dimensions in upright orientation
      const isRotated90 = Math.abs(rotDeg % 180) === 90;
      const effW = isRotated90 ? d : w;
      const effH = isRotated90 ? w : d;
      const barW = Math.max(0.28, effW * 0.78);
      const barH = Math.max(0.055, Math.min(0.085, effH * 0.14));
      const fillRatio = stats ? Math.min(1, Math.max(0, stats.pct / 100)) : 0;
      const codeFontSize = Math.min(0.18, Math.max(0.1, effW * 0.19));
      const pctFontSize = Math.min(0.14, Math.max(0.085, effW * 0.14));

      return (
        <g
          key={o.id}
          transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
          opacity={dimOpacity}
          onPointerDown={(e) => handlePointerDownObj(e, o)}
          className={cursorClass}
        >
          {/* Rack Card Shadow / Highlight Ring */}
          {(isSelected || isHighlighted) && (
            <rect
              x={-w / 2 - 0.06}
              y={-d / 2 - 0.06}
              width={w + 0.12}
              height={d + 0.12}
              rx={0.07}
              fill="none"
              stroke="#4f46e5"
              strokeWidth={0.045}
            />
          )}

          {/* Main Rack Box */}
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            rx={0.05}
            fill={cardFill}
            stroke={cardStroke}
            strokeWidth={strokeW}
          />

          {/* Left status accent bar */}
          {useBlueprintCard && stats && (
            <rect
              x={-w / 2 + 0.015}
              y={-d / 2 + 0.015}
              width={0.055}
              height={Math.max(0.05, d - 0.03)}
              rx={0.025}
              fill={stats.barHex}
            />
          )}

          {/* Upright Rack Label + Percentage + Progress Bar */}
          {showLabels && (
            <g transform={`rotate(${-rotDeg})`} className="pointer-events-none select-none">
              <text
                x={0}
                y={stats ? -effH * 0.22 : 0.03}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={codeFontSize}
                fontWeight={800}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fill={useBlueprintCard && stats ? stats.textHex : '#0f172a'}
              >
                {labelCode.length > 10 ? `${labelCode.slice(0, 9)}…` : labelCode}
              </text>

              {stats && (
                <>
                  <text
                    x={0}
                    y={0.02}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={pctFontSize}
                    fontWeight={800}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill={stats.bucket === 'OVER' ? '#be123c' : '#334155'}
                  >
                    {stats.bucket === 'OVER'
                      ? `${stats.curQty}/${stats.maxCap} OVER`
                      : `${stats.pct}%`}
                  </text>

                  {/* Embedded Horizontal Progress Bar */}
                  <rect
                    x={-barW / 2}
                    y={effH * 0.19}
                    width={barW}
                    height={barH}
                    rx={barH / 2}
                    fill="#e2e8f0"
                  />
                  {fillRatio > 0 && (
                    <rect
                      x={-barW / 2}
                      y={effH * 0.19}
                      width={Math.max(barH, barW * fillRatio)}
                      height={barH}
                      rx={barH / 2}
                      fill={stats.barHex}
                    />
                  )}
                </>
              )}
            </g>
          )}

          {/* Overlap stack count badge */}
          {hasStack && (
            <g transform={`translate(${w / 2 - 0.04}, ${-d / 2 + 0.04}) rotate(${-rotDeg})`}>
              <circle r={0.15} fill="#4f46e5" stroke="#ffffff" strokeWidth={0.025} />
              <text
                x={0}
                y={0.01}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={0.12}
                fontWeight={900}
                fill="#ffffff"
                className="pointer-events-none select-none font-mono"
              >
                ×{stack.length}
              </text>
            </g>
          )}
        </g>
      );
    }

    // 3. AREA / ZONES & OTHER FURNITURE
    const fillColor = isZone ? o.tc || o.c || '#3b82f6' : o.c || '#94a3b8';
    const fillOpacity = isZone ? (isSelected ? 0.24 : 0.12) : 0.42;
    const strokeColor = isSelected ? '#4f46e5' : isZone ? o.tc || o.c || '#3b82f6' : '#64748b';
    const labelText = o.wmsCode || o.tg || (isZone ? o.n : '');

    return (
      <g
        key={o.id}
        transform={`translate(${o.x}, ${o.z}) rotate(${rotDeg})`}
        opacity={dimOpacity}
        onPointerDown={(e) => handlePointerDownObj(e, o)}
        className={cursorClass}
      >
        <rect
          x={-w / 2}
          y={-d / 2}
          width={w}
          height={d}
          rx={isZone ? 0.09 : 0.03}
          fill={fillColor}
          fillOpacity={fillOpacity}
          stroke={strokeColor}
          strokeWidth={isSelected ? 0.05 : 0.025}
          strokeDasharray={isZone ? '0.14 0.08' : undefined}
        />
        {showLabels && labelText && (
          <g transform={`rotate(${-rotDeg})`} className="pointer-events-none select-none">
            <text
              x={0}
              y={0.02}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={isZone ? 0.22 : 0.14}
              fontWeight={800}
              fill={isZone ? '#1e293b' : '#334155'}
              className="dark:fill-slate-100"
              style={{ paintOrder: 'stroke', stroke: 'rgba(255,255,255,0.85)', strokeWidth: 0.04 }}
            >
              {labelText.length > 18 ? `${labelText.slice(0, 17)}…` : labelText}
            </text>
          </g>
        )}
      </g>
    );
  };

  // Minimap click recenter handler
  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    setPan({
      x: (nx - 0.5) * baseW,
      z: (ny - 0.5) * baseH,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 w-full min-w-0">
      {/* =====================================================================
          LEFT / MAIN: BLUEPRINT-GRADE 2D INTERACTIVE FLOORPLAN CANVAS
          ===================================================================== */}
      <div className="lg:col-span-8 xl:col-span-9 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 flex flex-col min-w-0">
        {/* ROW 1: Floor Tabs + Interaction Mode Switcher (Pantau Denah vs Atur Tata Letak) */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          {/* Floor Selector */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap">
            {(layout.floors || []).map((fl, idx) => {
              const isAct = idx === activeFloorIdx;
              const label = getFloorLabel(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectFloor(idx)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 border ${
                    isAct
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white shadow-2xs'
                      : 'bg-slate-50 dark:bg-[#0E1420] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`text-[10px] font-mono ${
                      isAct ? 'opacity-80' : 'text-slate-400'
                    }`}
                  >
                    {fl.L}×{fl.W}m
                  </span>
                  {Boolean(fl.lk) && <Lock className="w-3 h-3 opacity-75" />}
                </button>
              );
            })}
          </div>

          {/* Mode Toggle: Pantau Denah (Safe) vs Atur Tata Letak (Edit -> Auto-Sync 3D) */}
          {forceViewOnly ? (
            <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shrink-0 self-start md:self-auto">
              Preview Only (Pantau)
            </span>
          ) : (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0E1420] rounded-xl border border-slate-200 dark:border-slate-800 shrink-0 self-start md:self-auto">
              <button
                type="button"
                onClick={() => setInteractionMode('VIEW')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  interactionMode === 'VIEW'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Mode Pantau Aman: klik rak untuk lihat isi & seret untuk menggeser tampilan"
              >
                <Compass className="w-3.5 h-3.5 text-indigo-500" />
                <span>Pantau Denah</span>
              </button>
              <button
                type="button"
                onClick={() => setInteractionMode('EDIT')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  interactionMode === 'EDIT'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Mode Editor Tata Letak: tambah/geser/putar rak & fasilitas (otomatis memperbarui 3D)"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Atur Tata Letak</span>
              </button>
            </div>
          )}
        </div>

        {/* ROW 2: Blueprint Search + Clickable Status Legend (Over / Hampir Penuh / Normal / Sangat Sedikit) */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={canvasSearch}
              onChange={(e) => setCanvasSearch(e.target.value)}
              placeholder="Cari Kode Rak (A001, B001-005, C) / Area..."
              className="w-full h-8 pl-8 pr-14 text-xs font-medium rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
            {canvasSearch && (
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {matchedSearchObjIds && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-mono font-bold">
                    {matchedSearchObjIds.size}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setCanvasSearch('')}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Clickable Status Filter Legend */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap text-[11px]">
            {(
              [
                { id: 'OVER', label: 'Over (>100%)', count: floorStats.overCount, dot: 'bg-rose-500', activeCls: 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300' },
                { id: 'WARN', label: 'Hampir Penuh (80-99%)', count: floorStats.warnCount, dot: 'bg-amber-500', activeCls: 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300' },
                { id: 'NORMAL', label: 'Normal (<80%)', count: floorStats.normalCount, dot: 'bg-emerald-500', activeCls: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300' },
                { id: 'LOW', label: 'Sangat Sedikit (<10%)', count: floorStats.lowCount, dot: 'bg-slate-400', activeCls: 'bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-800 dark:text-slate-200' },
              ] as const
            ).map((item) => {
              const isAct = statusFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter((prev) => (prev === item.id ? 'ALL' : item.id))}
                  className={`px-2 py-1 rounded-lg border font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    isAct
                      ? item.activeCls
                      : 'bg-white dark:bg-[#0E1420] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${item.dot} shrink-0`} />
                  <span>{item.label}</span>
                  <span className="font-mono text-[10px] opacity-80">{item.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ROW 3 (EDIT MODE): Complete Architectural & Rack Palette -> Auto-Sync 3D */}
        {interactionMode === 'EDIT' && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-900/60">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap">
              <span className="text-[11px] font-extrabold text-indigo-800 dark:text-indigo-300 mr-1 shrink-0">
                Tambah ke Denah:
              </span>
              {(
                [
                  { type: 'shelf', label: 'Rak', icon: Package },
                  { type: 'koli', label: 'Koli', icon: Layers },
                  { type: 'zone', label: 'Area / Zona', icon: Tag },
                  { type: 'walkway', label: 'Walkway', icon: Footprints },
                  { type: 'qc_desk', label: 'Meja QC', icon: Monitor },
                  { type: 'packing_area', label: 'Peti / Packing', icon: Square },
                  { type: 'wall', label: 'Dinding', icon: Plus },
                  { type: 'door', label: 'Pintu', icon: DoorOpen },
                  { type: 'stairs', label: 'Tangga', icon: Plus },
                ] as const
              ).map(({ type, label, icon: Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleAddObject(type)}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0 shadow-2xs"
                >
                  <Icon className="w-3 h-3 text-indigo-500" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
              <Grid className="w-3 h-3 text-slate-400" />
              <span>Snap:</span>
              <select
                value={snapStep}
                onChange={(e) => setSnapStep(Number(e.target.value))}
                className="bg-transparent font-mono font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value={0}>Bebas</option>
                <option value={0.05}>5 cm</option>
                <option value={0.1}>10 cm</option>
                <option value={0.25}>25 cm</option>
                <option value={0.5}>50 cm</option>
              </select>
            </label>
          </div>
        )}

        {/* ROW 4: Compact Utility Bar (Heatmap, Label, Furnitur, Floor Summary) */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleHeatmap}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                heatmapActive
                  ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Flame className={`w-3.5 h-3.5 ${heatmapActive ? 'text-amber-500' : 'text-slate-400'}`} />
              <span>Warna Kapasitas: {heatmapActive ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center gap-1 cursor-pointer"
            >
              {showLabels ? (
                <Eye className="w-3.5 h-3.5 text-indigo-500" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>Label</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFurniture((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                showFurniture
                  ? 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  : 'bg-slate-100 dark:bg-[#0E1420] text-slate-400 border-slate-200 dark:border-slate-800'
              }`}
            >
              <span>Furnitur: {showFurniture ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span>{floorStats.zones} Zona</span>
            <span aria-hidden="true">·</span>
            <span>{floorStats.racks} Rak</span>
            {floorStats.unmappedRacks > 0 && (
              <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-sans font-bold">
                {floorStats.unmappedRacks} belum berkode
              </span>
            )}
          </div>
        </div>

        {/* INTERACTIVE BLUEPRINT SVG VIEWPORT */}
        <div className="relative flex-1 min-h-[460px] lg:min-h-[580px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1324] overflow-hidden select-none">
          {/* Floor Blueprint Title Banner (top-left inside canvas) */}
          <div className="absolute top-2.5 left-2.5 z-10 pointer-events-none">
            <div className="px-3 py-1 rounded-lg bg-white/92 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 shadow-2xs backdrop-blur-xs">
              <div className="text-[11px] font-black tracking-wide text-slate-800 dark:text-slate-100 uppercase">
                DENAH {FLOOR_LABELS[activeFloorIdx] || `LANTAI ${activeFloorIdx + 1}`} — CHOCOCHIPS WAREHOUSE
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {currentFloor.L}m × {currentFloor.W}m · Mode:{' '}
                {interactionMode === 'VIEW' ? 'Pantau (Seret utk Geser)' : 'Edit Tata Letak (Auto-Sync 3D)'}
              </div>
            </div>
          </div>

          <svg
            ref={svgRef}
            viewBox={`${vbX} ${vbY} ${vbWidth} ${vbHeight}`}
            className={`w-full h-full block touch-none ${
              interactionMode === 'VIEW' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
            }`}
            onPointerDown={(e) => {
              if (
                interactionMode === 'VIEW' ||
                e.target === e.currentTarget ||
                (e.target as Element)?.getAttribute('data-bg') === '1'
              ) {
                handleStartCanvasPan(e);
              }
            }}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
          >
            {/* Outer Background Hit Target */}
            <rect
              data-bg="1"
              x={vbX - 10}
              y={vbY - 10}
              width={vbWidth + 20}
              height={vbHeight + 20}
              fill="transparent"
            />

            {/* Architectural Outer Floor Slab + Thick Perimeter Blueprint Wall */}
            <rect
              data-bg="1"
              x={-currentFloor.L / 2 - 0.12}
              y={-currentFloor.W / 2 - 0.12}
              width={currentFloor.L + 0.24}
              height={currentFloor.W + 0.24}
              rx={0.12}
              fill="#334155"
              fillOpacity={0.18}
              stroke="#334155"
              strokeWidth={0.07}
            />
            <rect
              data-bg="1"
              x={-currentFloor.L / 2}
              y={-currentFloor.W / 2}
              width={currentFloor.L}
              height={currentFloor.W}
              rx={0.04}
              fill="#ffffff"
              fillOpacity={0.92}
              className="dark:fill-[#111c33]"
              stroke="#475569"
              strokeWidth={0.045}
            />

            {/* 1m Blueprint Grid Lines & Meter Rulers */}
            {gridTicks.xs.map((gx) => (
              <g key={`gx-${gx}`} className="pointer-events-none">
                <line
                  x1={gx}
                  y1={-currentFloor.W / 2}
                  x2={gx}
                  y2={currentFloor.W / 2}
                  stroke="#94a3b8"
                  strokeOpacity={gx === 0 ? 0.32 : 0.16}
                  strokeWidth={gx === 0 ? 0.022 : 0.012}
                />
                <text
                  x={gx}
                  y={-currentFloor.W / 2 - 0.22}
                  textAnchor="middle"
                  fontSize={0.17}
                  fontFamily="monospace"
                  fill="#64748b"
                >
                  {gx}m
                </text>
              </g>
            ))}
            {gridTicks.zs.map((gz) => (
              <g key={`gz-${gz}`} className="pointer-events-none">
                <line
                  x1={-currentFloor.L / 2}
                  y1={gz}
                  x2={currentFloor.L / 2}
                  y2={gz}
                  stroke="#94a3b8"
                  strokeOpacity={gz === 0 ? 0.32 : 0.16}
                  strokeWidth={gz === 0 ? 0.022 : 0.012}
                />
                <text
                  x={-currentFloor.L / 2 - 0.24}
                  y={gz + 0.05}
                  textAnchor="end"
                  fontSize={0.17}
                  fontFamily="monospace"
                  fill="#64748b"
                >
                  {gz}m
                </text>
              </g>
            ))}

            {/* Layer 1: Area Zones (background regions) */}
            {layeredFloorObjs.zones.map(renderSvgObj)}

            {/* Layer 2: Architecture (walkway, packing_area, stairs, walls, doors, bath) */}
            {layeredFloorObjs.arch.map(renderSvgObj)}

            {/* Layer 3: Furniture & QC Desks (optional toggle) */}
            {showFurniture && layeredFloorObjs.furniture.map(renderSvgObj)}

            {/* Layer 4: Storage Racks & Koli (foreground) */}
            {layeredFloorObjs.storage.map(renderSvgObj)}
          </svg>

          {/* FLOATING ZOOM CONTROLS (+ / - / Fit) — Bottom Left */}
          <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-xl p-1 shadow-md backdrop-blur-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.25).toFixed(2))))}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Perkecil Denah"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-1.5 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Perbesar Denah"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="h-8 px-2 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1"
              title="Pas Layar (Reset Zoom & Posisi)"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </div>

          {/* Selection Counter Pill */}
          {selectedIds.length > 0 && (
            <div className="absolute top-2.5 right-2.5 z-10 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold shadow-md flex items-center gap-2">
              <span>{selectedIds.length} objek terpilih</span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="hover:text-indigo-200 cursor-pointer"
                title="Batalkan Pilihan"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* INTERACTIVE MINIMAP — Bottom Right (Desktop / Tablet >= sm) */}
          <div
            className="hidden sm:block absolute bottom-3 right-3 z-10 w-40 h-20 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 shadow-lg p-1.5 backdrop-blur-xs"
            title="Minimap — klik untuk lompat ke area denah"
          >
            <svg
              viewBox={`${-baseW / 2} ${-baseH / 2} ${baseW} ${baseH}`}
              className="w-full h-full cursor-pointer"
              onClick={handleMinimapClick}
            >
              <rect
                x={-currentFloor.L / 2}
                y={-currentFloor.W / 2}
                width={currentFloor.L}
                height={currentFloor.W}
                fill="#f1f5f9"
                className="dark:fill-slate-800"
                stroke="#64748b"
                strokeWidth={0.14}
              />
              {layeredFloorObjs.storage.map((r) => {
                const st = objStatsMap.get(r.id);
                return (
                  <rect
                    key={r.id}
                    x={r.x - r.w / 2}
                    y={r.z - r.d / 2}
                    width={Math.max(0.25, r.w)}
                    height={Math.max(0.25, r.d)}
                    fill={st ? st.barHex : '#94a3b8'}
                    rx={0.05}
                  />
                );
              })}
              {/* Current Viewport Indicator */}
              <rect
                x={vbX}
                y={vbY}
                width={vbWidth}
                height={vbHeight}
                fill="#4f46e5"
                fillOpacity={0.12}
                stroke="#4f46e5"
                strokeWidth={0.18}
              />
            </svg>
          </div>
        </div>
      </div>

      {/* =====================================================================
          RIGHT PANEL: INSPECTOR & BULK TABLE (Desktop >= lg, also below on mobile in Edit mode)
          ===================================================================== */}
      <div className="lg:col-span-4 xl:col-span-3 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col gap-3 min-w-0">
        {/* Panel Mode Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#0E1420] rounded-xl border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setRightTab('INSPECTOR')}
            className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              rightTab === 'INSPECTOR'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{interactionMode === 'VIEW' ? 'Detail Rak' : 'Setup Terpilih'}</span>
          </button>
          <button
            type="button"
            onClick={() => setRightTab('BULK_TABLE')}
            className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              rightTab === 'BULK_TABLE'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Daftar &amp; Massal</span>
          </button>
        </div>

        {rightTab === 'INSPECTOR' ? (
          <div className="flex-1 overflow-y-auto space-y-3 pr-0.5 max-h-[600px]">
            {/* CASE A: MULTI-SELECTION */}
            {selectedIds.length > 1 ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-indigo-950 dark:text-indigo-200">
                      {selectedIds.length} Objek Dipilih
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Batal Pilih
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={handleRotateSelected}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="w-3 h-3" /> Putar 90°
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicateSelected}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Duplikat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleLockSelected()}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" /> Kunci/Buka
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Hapus
                    </button>
                  </div>
                </div>

                {/* Bulk Area Label */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Penamaan Area Massal</span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={bulkAreaLabel}
                      onChange={(e) => setBulkAreaLabel(e.target.value)}
                      placeholder="Mis. Section A - DRESS"
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleApplyBulkAreaLabel}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shrink-0"
                    >
                      Terapkan
                    </button>
                  </div>
                </div>

                {/* Sequential Auto-Numbering WMS Location Codes */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Penomoran Kode Rak Berurutan</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Mengisi kode lokasi WMS otomatis (kiri ➔ kanan, belakang ➔ depan).
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">Prefix</span>
                      <input
                        type="text"
                        value={seqPrefix}
                        onChange={(e) => setSeqPrefix(e.target.value.toUpperCase())}
                        placeholder="A"
                        className="w-full px-2.5 py-1.5 font-mono font-bold rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">Mulai Nomor</span>
                      <NumberInput
                        min={1}
                        value={seqStart}
                        selectOnFocus
                        onValueChange={(val) => setSeqStart(Math.max(1, val))}
                        className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">Slot per Rak</span>
                      <NumberInput
                        min={1}
                        max={50}
                        value={seqSlotsPerRack}
                        selectOnFocus
                        onValueChange={(val) => setSeqSlotsPerRack(Math.max(1, val))}
                        className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">Digit Pad</span>
                      <NumberInput
                        min={1}
                        max={5}
                        emptyFallback={3}
                        value={seqPad}
                        selectOnFocus
                        onValueChange={(val) => setSeqPad(Math.max(1, val))}
                        className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplySequentialCodes}
                    className="w-full py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shadow-2xs"
                  >
                    Terapkan Kode ke {selectedIds.length} Objek
                  </button>
                </div>
              </div>
            ) : primarySelectedObj ? (
              /* CASE B: SINGLE OBJECT SELECTED */
              <div className="space-y-3">
                {/* Stack Switcher when multiple racks share exact (x, z) */}
                {activeStack.length > 1 && (
                  <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 space-y-1.5">
                    <div className="text-[11px] font-extrabold text-indigo-800 dark:text-indigo-300 flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5" />
                      <span>{activeStack.length} Rak Bertumpuk di Titik Ini:</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {activeStack.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setSelectedIds([st.id])}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border cursor-pointer ${
                            st.id === primarySelectedObj.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {st.wmsCode || st.tg || `#${st.id}`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Header Badge + Quick Actions */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      {TYPE_LABEL_MAP[primarySelectedObj.type] || primarySelectedObj.type} · Lantai{' '}
                      {primarySelectedObj.floor + 1}
                    </span>
                    <div className="text-sm font-black font-mono text-slate-900 dark:text-white truncate">
                      {primarySelectedObj.wmsCode || primarySelectedObj.tg || primarySelectedObj.n}
                    </div>
                  </div>
                  {interactionMode === 'EDIT' ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleLockSelected()}
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          primarySelectedObj.lk
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 border-amber-300 dark:border-amber-700'
                            : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                        }`}
                        title={primarySelectedObj.lk ? 'Buka Kunci Posisi' : 'Kunci Posisi'}
                      >
                        {primarySelectedObj.lk ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(primarySelectedObj.lk)}
                        onClick={handleRotateSelected}
                        className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                        title="Putar 90°"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleDuplicateSelected}
                        className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                        title="Duplikat"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(primarySelectedObj.lk)}
                        onClick={handleDeleteSelected}
                        className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 disabled:opacity-40 cursor-pointer"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setInteractionMode('EDIT')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 hover:text-indigo-600 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Ubah</span>
                    </button>
                  )}
                </div>

                {/* Live WMS Slot Occupancy Card */}
                {primarySelectedStats && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        Okupansi Live ({primarySelectedStats.codes.length} slot)
                      </span>
                      <span
                        className="font-mono font-black"
                        style={{ color: primarySelectedStats.barHex }}
                      >
                        {primarySelectedStats.curQty}/{primarySelectedStats.maxCap} pcs (
                        {primarySelectedStats.pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, primarySelectedStats.pct)}%`,
                          backgroundColor: primarySelectedStats.barHex,
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto pt-0.5">
                      {primarySelectedStats.codes.map((code) => {
                        const sl = rackSlotsMap[code];
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => onOpenPrintModal?.(code)}
                            className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer flex items-center gap-1"
                            title="Klik untuk detail/cetak rak"
                          >
                            <Printer className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                            <span>{code}</span>
                            {sl && (
                              <span className="text-slate-400">
                                {sl.currentQty}/{sl.maxCapacity}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {primarySelectedStats.codes[0] && onOpenPrintModal && (
                      <button
                        type="button"
                        onClick={() => onOpenPrintModal(primarySelectedStats.codes[0])}
                        className="w-full py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Lihat &amp; Cetak Isi Rak</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Editable Properties (shown in EDIT mode, or compact summary in VIEW mode) */}
                {interactionMode === 'EDIT' && (
                  <>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Penamaan Area / Label Penanda
                      </label>
                      <input
                        type="text"
                        value={primarySelectedObj.tg || ''}
                        onChange={(e) => handlePatchObj(primarySelectedObj.id, { tg: e.target.value })}
                        placeholder="Mis. Section A - DRESS atau Meja QC"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {AREA_PRESETS.slice(0, 6).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handlePatchObj(primarySelectedObj.id, { tg: preset })}
                            className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-[10px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Nama Objek
                      </label>
                      <input
                        type="text"
                        value={primarySelectedObj.n || ''}
                        onChange={(e) => handlePatchObj(primarySelectedObj.id, { n: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Kode Lokasi WMS (Rentang atau Daftar)
                      </label>
                      <input
                        type="text"
                        value={primarySelectedObj.wmsCode || ''}
                        onChange={(e) =>
                          handlePatchObj(primarySelectedObj.id, { wmsCode: e.target.value.toUpperCase() })
                        }
                        placeholder="A001-A005, STUDIO, SHOPEE,TIKTOK"
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                      <div className="flex flex-wrap gap-1">
                        {['STUDIO', 'SHOPEE,TIKTOK', 'IGLIVE', 'TRANSIT'].map((token) => (
                          <button
                            key={token}
                            type="button"
                            onClick={() => handlePatchObj(primarySelectedObj.id, { wmsCode: token })}
                            className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
                          >
                            {token}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Warna Area / Objek
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {QUICK_COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              handlePatchObj(
                                primarySelectedObj.id,
                                primarySelectedObj.type === 'zone' ? { c: hex, tc: hex } : { c: hex }
                              )
                            }
                            className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                              (primarySelectedObj.c || '').toLowerCase() === hex
                                ? 'scale-110 ring-2 ring-indigo-500 border-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                        <input
                          type="color"
                          value={primarySelectedObj.c || '#4f46e5'}
                          onChange={(e) =>
                            handlePatchObj(
                              primarySelectedObj.id,
                              primarySelectedObj.type === 'zone'
                                ? { c: e.target.value, tc: e.target.value }
                                : { c: e.target.value }
                            )
                          }
                          className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
                      {(
                        [
                          { key: 'x', label: 'Posisi X', step: 0.05 },
                          { key: 'z', label: 'Posisi Z', step: 0.05 },
                          { key: 'rot', label: 'Rotasi (°)', step: 15 },
                          { key: 'w', label: 'Panjang (m)', step: 0.1 },
                          { key: 'd', label: 'Lebar (m)', step: 0.1 },
                          { key: 'h', label: 'Tinggi (m)', step: 0.1 },
                        ] as const
                      ).map((fld) => {
                        const lockedField =
                          Boolean(primarySelectedObj.lk) && ['x', 'z', 'rot'].includes(fld.key);
                        return (
                          <label key={fld.key} className="space-y-0.5">
                            <span className="text-[10px] font-bold text-slate-500">{fld.label}</span>
                            <NumberInput
                              step={fld.step}
                              allowDecimal
                              allowNegative={!['w', 'd', 'h'].includes(fld.key)}
                              disabled={lockedField}
                              value={Number((primarySelectedObj as any)[fld.key] ?? 0)}
                              onValueChange={(val) => {
                                if (['w', 'd', 'h'].includes(fld.key) && val <= 0.01) return;
                                handlePatchObj(primarySelectedObj.id, { [fld.key]: val });
                              }}
                              className="w-full px-2 py-1 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white disabled:opacity-50"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* CASE C: NO SELECTION — OVERVIEW + ZONES + UNMAPPED RACKS */
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapIcon className="w-4 h-4 text-indigo-500" />
                    <span>Denah {getFloorLabel(activeFloorIdx)}</span>
                  </div>
                  {buildingName && (
                    <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      {buildingName}
                      {buildingPrefixes && buildingPrefixes.length > 0
                        ? ` · Prefix: ${buildingPrefixes.join(', ')}`
                        : ''}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {interactionMode === 'VIEW'
                      ? 'Klik rak pada denah untuk melihat keterisian & isi stok, atau aktifkan "Atur Tata Letak" untuk mengubah posisi rak & fasilitas (otomatis memperbarui tampilan 3D).'
                      : 'Klik & seret objek untuk mengatur posisi di denah 2D. Semua perubahan langsung tersinkron ke tampilan 3D.'}
                  </p>
                </div>

                {/* Quick List of Existing Zones on this Floor */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Area / Zona di Lantai {activeFloorIdx + 1} ({layeredFloorObjs.zones.length})
                  </div>
                  {layeredFloorObjs.zones.length === 0 ? (
                    <div className="p-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-400 text-center">
                      Belum ada area di lantai ini. Aktifkan mode Atur Tata Letak untuk menambahkan.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {layeredFloorObjs.zones.map((z) => (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => setSelectedIds([z.id])}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1420] hover:border-indigo-400 text-left flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: z.tc || z.c || '#4f46e5' }}
                            />
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {z.tg || z.n}
                            </span>
                          </div>
                          {z.wmsCode && (
                            <span className="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                              {z.wmsCode}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Unmapped Racks Alert */}
                {floorStats.unmappedRacks > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>Rak Belum Berkode WMS ({floorStats.unmappedRacks})</span>
                    </div>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {layeredFloorObjs.storage
                        .filter((r) => !r.wmsCode)
                        .map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              setInteractionMode('EDIT');
                              setSelectedIds([r.id]);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 text-left flex items-center justify-between text-xs cursor-pointer hover:border-amber-400"
                          >
                            <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                              {r.tg || r.n} (#{r.id})
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              ({r.x.toFixed(1)}, {r.z.toFixed(1)})
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* TAB 2: BULK INLINE TABLE FOR RAPID AREA & CODE SETUP */
          <div className="flex-1 flex flex-col gap-2 min-h-0 max-h-[600px]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={bulkSearch}
                onChange={(e) => setBulkSearch(e.target.value)}
                placeholder="Cari nama area / kode rak..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px]">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'RACKS', label: 'Rak & Koli' },
                  { id: 'ZONES', label: 'Area / Zona' },
                  { id: 'UNMAPPED', label: 'Belum Berkode' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setBulkFilter(f.id)}
                  className={`px-2 py-1 rounded-lg font-bold border whitespace-nowrap cursor-pointer ${
                    bulkFilter === f.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-[#0E1420] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
              {bulkFilteredObjs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Tidak ada objek pada filter ini.
                </div>
              ) : (
                bulkFilteredObjs.map((o) => {
                  const isSel = selectedIds.includes(o.id);
                  const st = objStatsMap.get(o.id) || null;
                  return (
                    <div
                      key={o.id}
                      className={`p-2 rounded-xl border space-y-1.5 transition-colors ${
                        isSel
                          ? 'bg-indigo-50/60 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-700'
                          : 'bg-slate-50/60 dark:bg-[#0E1420] border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIds([o.id]);
                            setPan({ x: o.x, z: o.z });
                          }}
                          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer truncate"
                          title="Sorot & fokuskan di denah 2D"
                        >
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>
                            {TYPE_LABEL_MAP[o.type] || o.type} #{o.id}
                          </span>
                        </button>
                        {st && (
                          <span
                            className="text-[10px] font-mono font-bold shrink-0"
                            style={{ color: st.barHex }}
                          >
                            {st.curQty}/{st.maxCap} ({st.pct}%)
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={o.tg || ''}
                          onChange={(e) => handlePatchObj(o.id, { tg: e.target.value })}
                          placeholder="Label Area"
                          className="px-2 py-1 text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={o.wmsCode || ''}
                          onChange={(e) =>
                            handlePatchObj(o.id, { wmsCode: e.target.value.toUpperCase() })
                          }
                          placeholder="Kode WMS (A001-A005)"
                          className="px-2 py-1 text-[11px] font-mono font-bold rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* =====================================================================
          MOBILE SLIDE-UP BOTTOM SHEET RACK INSPECTOR (< 1024px in VIEW mode)
          ===================================================================== */}
      {mobileSheetObj &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[130] lg:hidden flex flex-col justify-end bg-slate-950/60 backdrop-blur-[2px] animate-in fade-in duration-150">
            <div
              className="flex-1"
              onClick={() => setMobileSheetObjId(null)}
              aria-hidden="true"
            />
            <div className="bg-white dark:bg-[#131d31] rounded-t-3xl border-t border-slate-200 dark:border-slate-800 shadow-2xl max-h-[82vh] flex flex-col animate-in slide-in-from-bottom-6 duration-200 pb-[env(safe-area-inset-bottom)]">
              <div className="pt-3 pb-1.5 flex justify-center">
                <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
              </div>
              <div className="px-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {TYPE_LABEL_MAP[mobileSheetObj.type] || mobileSheetObj.type} · Lantai{' '}
                    {mobileSheetObj.floor + 1}
                  </div>
                  <div className="text-base font-black font-mono text-slate-900 dark:text-white truncate">
                    {mobileSheetObj.wmsCode || mobileSheetObj.tg || mobileSheetObj.n}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSheetObjId(null)}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
                  aria-label="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto space-y-3">
                {mobileSheetStats ? (
                  <>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-600 dark:text-slate-300">
                          Keterisian ({mobileSheetStats.codes.length} slot)
                        </span>
                        <span
                          className="font-mono font-black"
                          style={{ color: mobileSheetStats.barHex }}
                        >
                          {mobileSheetStats.curQty}/{mobileSheetStats.maxCap} pcs (
                          {mobileSheetStats.pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, mobileSheetStats.pct)}%`,
                            backgroundColor: mobileSheetStats.barHex,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {mobileSheetStats.codes.map((code) => {
                        const sl = rackSlotsMap[code];
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => {
                              setMobileSheetObjId(null);
                              onOpenPrintModal?.(code);
                            }}
                            className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer active:scale-95"
                          >
                            <Printer className="w-3.5 h-3.5 text-slate-400" />
                            <span>{code}</span>
                            {sl && (
                              <span className="text-slate-400">
                                {sl.currentQty}/{sl.maxCapacity}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Objek fasilitas / area ini belum terhubung ke kode lokasi rak stok.
                  </p>
                )}
              </div>

              <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetObjId(null);
                    setInteractionMode('EDIT');
                    setSelectedIds([mobileSheetObj.id]);
                  }}
                  className="h-11 px-4 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Rak</span>
                </button>
                {mobileSheetStats?.codes[0] && onOpenPrintModal && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstCode = mobileSheetStats.codes[0];
                      setMobileSheetObjId(null);
                      onOpenPrintModal(firstCode);
                    }}
                    className="flex-1 h-11 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Lihat &amp; Cetak Isi Rak</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default Warehouse2DFloorplanEditor;
