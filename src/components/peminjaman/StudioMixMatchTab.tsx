import React, { useState, useEffect, useMemo, useDeferredValue, useRef, useCallback } from 'react';
import {
  Sparkles,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  Printer,
  ShoppingBag,
  ImagePlus,
  Copy,
  Download,
  CheckCircle2,
  AlertCircle,
  Package,
  Store,
  FolderPlus,
  Edit2,
  X,
  Loader2,
  Camera,
  Check,
  Tag,
  Palette,
  Ruler,
  Move,
  Maximize2,
  LayoutGrid,
  ArrowUp,
  ArrowDown,
  Minus,
  Columns3,
  GripVertical,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { ChannelStockItem, KatalogBatch, ProductItem, StockRealtimeItem, UserSession } from '../../types';
import { DisplayBorrowCartItem } from './LiveDisplayTab';
import {
  DEFAULT_ONLINE_FULFILMENT_SETUP,
  OnlineFulfilmentSetup,
  fetchOnlineFulfilmentSetup,
} from '../../services/onlineFulfilmentService';
import { getAllStoreStocksForSku } from '../../utils/storePullRequestUtils';
import {
  KATALOG_STORAGE_KEY,
  loadKatalogBatches,
  parseStoredKatalogBatches,
} from '../katalog/katalogStorage';
import {
  STUDIO_MIXMATCH_SLOT_ORDER,
  StudioMixMatchSlot,
  StudioStylingLook,
  StudioStylingLookItem,
  StudioStylingSession,
  createDefaultStudioLook,
  createDefaultStudioStylingSession,
  fetchStudioStylingSessions,
  saveStudioStylingSessions,
  uploadStylingCustomImageToGdrive,
} from '../../services/studioMixMatchService';
import {
  extractBaseStyleAndColor,
  normalizeDisplayProductKey,
  resolveDisplayCategoryGroup,
} from '../../services/liveDisplayService';
import {
  fetchMasterProductDealposChannelsBySkus,
  fetchStockForSkus,
  getMemoryStokFisikCache,
} from '../../services/supabase';
import { sortLocationsByChannelStrategy } from '../../utils/pickingAllocationEngine';
import { getAllInventoryStocksFromLocalDb, getLocalDbMeta } from '../../services/localDb';
import { buildProductLookupMap } from '../../utils/productLookup';
import { cleanProductName, getSizeWeight, resolveProductDisplaySize, resolveProductName } from '../../utils/sortUtils';
import { isCorruptedSku } from '../../utils/anomalyUtils';

const IDB_FULFILMENT_SETUP_KEY = 'wms_online_fulfilment_setup_b_idb_v2';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Normalisasi nama model HANYA untuk pencocokan referensi gambar Katalog Produk
 * (menghapus tag kurung seperti `(New)` / `(Restock)` dan awalan seri seperti `SC - ` / `EOS - `).
 * Data item & SKU tetap menggunakan nama verbatim Master Produk.
 */
function normalizeModelRefKey(name: string): string {
  return cleanProductName(String(name || ''))
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function stripSeriesPrefixForPhoto(name: string): string {
  return String(name || '')
    .replace(/^[A-Za-z0-9]{1,6}\s*-\s+/, '')
    .trim();
}

const OUTFIT_VERTICAL_RANK: Record<StudioMixMatchSlot, number> = {
  Outer: 0,
  Atasan: 1,
  Dress: 2,
  Set: 3,
  Bawahan: 4,
  Aksesoris: 5,
  Lainnya: 6,
};

function getOutfitVerticalRank(slot: StudioMixMatchSlot): number {
  return OUTFIT_VERTICAL_RANK[slot] ?? 6;
}

function sortLookItemsTopToBottom(items: StudioStylingLookItem[]): StudioStylingLookItem[] {
  return [...items].sort((a, b) => {
    const rankDiff = getOutfitVerticalRank(a.slot) - getOutfitVerticalRank(b.slot);
    if (rankDiff !== 0) return rankDiff;
    return String(a.addedAt || '').localeCompare(String(b.addedAt || ''));
  });
}

function extractStoreStockFromProduct(
  master: ProductItem | undefined,
  extraDp: Record<string, any> | undefined,
  storePriorityOrder: string[]
): Array<{ store: string; storeFullName: string; qty: number; isPriority: boolean }> {
  if (!master) return [];
  const sku = String(master.k || (master as any).sku || '').trim().toUpperCase();
  if (!sku) return [];

  // Gunakan helper otoritatif WMS (menghormati Urutan Prioritas Store & aman dari TP Tag Price)
  const effectiveMaster: ProductItem = extraDp
    ? {
        ...master,
        dealpos_channels: {
          ...(typeof master.dealpos_channels === 'object' ? master.dealpos_channels : {}),
          ...extraDp,
        },
      }
    : master;

  return getAllStoreStocksForSku(sku, [effectiveMaster], storePriorityOrder).map((opt) => ({
    store: opt.store,
    storeFullName: opt.storeFullName,
    qty: opt.qty,
    isPriority: Boolean(opt.isPriority),
  }));
}

interface KatalogPhotoRef {
  imageUrl: string;
  batchId?: string;
  batchName?: string;
  nomor?: string;
}

interface MasterStyleSizeVariant {
  sku: string;
  size: string;
  master: ProductItem;
}

interface MasterStyleColorGroup {
  colorKey: string;
  colorLabel: string;
  productName: string; // Verbatim Master Produk name (mis. "SC - Aeris Top Red")
  normalizedKey: string;
  sizes: MasterStyleSizeVariant[];
}

interface MasterStyleOption {
  styleKey: string;
  baseStyle: string;
  slot: StudioMixMatchSlot;
  imageUrl?: string;
  batchId?: string;
  batchName?: string;
  katalogNomor?: string;
  colors: MasterStyleColorGroup[];
  allSkus: string[];
  searchBlob: string;
}

interface StudioMixMatchTabProps {
  session: UserSession | null;
  mergedCatalog: ProductItem[];
  channelStocks: ChannelStockItem[];
  loadingChannelStock: boolean;
  canViewWarehouseStock: boolean;
  onRefreshChannelStock: () => Promise<void>;
  onAddProductsToBorrowCart: (items: DisplayBorrowCartItem[], targetStudioLabel: string) => void;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const StudioMixMatchTab: React.FC<StudioMixMatchTabProps> = ({
  session,
  mergedCatalog,
  channelStocks,
  loadingChannelStock,
  canViewWarehouseStock,
  onRefreshChannelStock,
  onAddProductsToBorrowCart,
  onShowToast,
}) => {
  // Sessions state
  const [sessions, setSessions] = useState<StudioStylingSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [selectedLookId, setSelectedLookId] = useState<string>('');
  const [loadingSessions, setLoadingSessions] = useState<boolean>(true);
  const [savingSessions, setSavingSessions] = useState<boolean>(false);

  // Sub-view & Mobile split toggle
  const [subView, setSubView] = useState<'board' | 'rekap'>('board');
  const [mobileBoardTab, setMobileBoardTab] = useState<'catalog' | 'look'>('look');
  const [boardDisplayMode, setBoardDisplayMode] = useState<'kanban' | 'grid' | 'freestyle'>('kanban');
  const [kanbanDragMode, setKanbanDragMode] = useState<'move' | 'copy'>('move');
  const [draggingKanbanItem, setDraggingKanbanItem] = useState<{ sourceLookId: string; itemId: string } | null>(null);
  const [dragOverLookId, setDragOverLookId] = useState<string | null>(null);
  const [showDesktopCatalogPicker, setShowDesktopCatalogPicker] = useState<boolean>(true);

  // Visual Catalog Photo Reference state (LocalStorage first = 0 byte egress)
  const [katalogBatches, setKatalogBatches] = useState<KatalogBatch[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return parseStoredKatalogBatches(localStorage.getItem(KATALOG_STORAGE_KEY));
    } catch {
      return [];
    }
  });
  const [loadingKatalogPhotos, setLoadingKatalogPhotos] = useState<boolean>(false);
  const hasAutoLoadedKatalogRef = useRef<boolean>(false);

  // Catalog Picker filters
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const deferredSearch = useDeferredValue(catalogSearch);
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [slotFilter, setSlotFilter] = useState<'ALL' | StudioMixMatchSlot>('ALL');
  const [onlyWithPhoto, setOnlyWithPhoto] = useState<boolean>(false);

  // Color & Size Variant Picker Modal
  const [pickerStyle, setPickerStyle] = useState<MasterStyleOption | null>(null);
  const [pickerColorIdx, setPickerColorIdx] = useState<number>(0);
  const [pickerSku, setPickerSku] = useState<string>('');
  const [pickerNotes, setPickerNotes] = useState<string>('');
  const [pickerCustomImageUrl, setPickerCustomImageUrl] = useState<string>('');
  const [uploadingPickerImg, setUploadingPickerImg] = useState<boolean>(false);
  const pickerFileRef = useRef<HTMLInputElement>(null);
  const [editingLookItemId, setEditingLookItemId] = useState<string | null>(null);

  // Per-card manual photo replacement (Google Drive) & Free-Style canvas interaction state
  const [uploadingCardItemId, setUploadingCardItemId] = useState<string | null>(null);
  const cardPhotoTargetRef = useRef<{ lookId: string; item: StudioStylingLookItem } | null>(null);
  const cardPhotoInputRef = useRef<HTMLInputElement>(null);
  const [selectedCanvasItemId, setSelectedCanvasItemId] = useState<string | null>(null);
  const [copyToLookTargetItem, setCopyToLookTargetItem] = useState<StudioStylingLookItem | null>(null);
  const [copySourceLookId, setCopySourceLookId] = useState<string | null>(null);
  const freestyleCanvasRef = useRef<HTMLDivElement>(null);
  const [dragPatch, setDragPatch] = useState<{
    itemId: string;
    x: number;
    y: number;
    width: number;
  } | null>(null);

  // Drag & Drop User Photo directly to Look Modal
  const dropPhotoFileInputRef = useRef<HTMLInputElement>(null);
  const dropPhotoTargetLookRef = useRef<string>('');
  const [droppedPhotoState, setDroppedPhotoState] = useState<{
    targetLookId: string;
    previewDataUrl: string;
    gdriveUrl: string;
    uploading: boolean;
    assignTab: 'master' | 'custom';
    masterSearch: string;
    selectedStyle: MasterStyleOption | null;
    selectedColorIdx: number;
    selectedSku: string;
    customProdCode: string;
    customName: string;
    customSlot: StudioMixMatchSlot;
    customSize: string;
    customNotes: string;
  } | null>(null);

  // Shared-SKU Borrow Quantity Reminder Modal
  const [borrowReminderModal, setBorrowReminderModal] = useState<{
    title: string;
    items: Array<{
      sku: string;
      nama_produk: string;
      size: string;
      lokasi: string;
      qty: number;
      lookTitles: string[];
      lookCount: number;
      whStock: number;
    }>;
  } | null>(null);

  // Store Priority Order dari Pengaturan Fulfilment (IDB local-first = 0 byte egress)
  const [storePriorityOrder, setStorePriorityOrder] = useState<string[]>(
    DEFAULT_ONLINE_FULFILMENT_SETUP.storePriority
  );
  const hasLoadedPriorityRef = useRef<boolean>(false);

  // Session Create / Rename modal
  const [sessionModalMode, setSessionModalMode] = useState<'create' | 'rename' | null>(null);
  const [sessionNameDraft, setSessionNameDraft] = useState<string>('');
  const [sessionDateDraft, setSessionDateDraft] = useState<string>(() => new Date().toISOString().slice(0, 10));

  // Look Rename modal
  const [editingLookId, setEditingLookId] = useState<string | null>(null);
  const [lookTitleDraft, setLookTitleDraft] = useState<string>('');

  // Custom Non-SKU Product Modal (with GDrive image upload)
  const [customModalOpen, setCustomModalOpen] = useState<boolean>(false);
  const [customName, setCustomName] = useState<string>('');
  const [customProdCode, setCustomProdCode] = useState<string>('');
  const [customSlot, setCustomSlot] = useState<StudioMixMatchSlot>('Atasan');
  const [customSize, setCustomSize] = useState<string>('');
  const [customNotes, setCustomNotes] = useState<string>('');
  const [customPreviewDataUrl, setCustomPreviewDataUrl] = useState<string>('');
  const [customGdriveUrl, setCustomGdriveUrl] = useState<string>('');
  const [uploadingCustomImg, setUploadingCustomImg] = useState<boolean>(false);
  const customFileRef = useRef<HTMLInputElement>(null);

  // Warehouse & DealPOS Store stock lookup state (Zero-Waste Egress)
  const [whStockBySku, setWhStockBySku] = useState<Record<string, StockRealtimeItem[]>>({});
  const [loadingWhStock, setLoadingWhStock] = useState<boolean>(false);
  const [extraDealposBySku, setExtraDealposBySku] = useState<Record<string, any>>({});
  const [loadingStoreStock, setLoadingStoreStock] = useState<boolean>(false);
  const lastFetchedWhSigRef = useRef<string>('');
  const lastFetchedDpSigRef = useRef<string>('');

  // Initial load Styling Sessions & Store Priority Order
  useEffect(() => {
    let active = true;
    setLoadingSessions(true);
    fetchStudioStylingSessions(false)
      .then((list) => {
        if (!active) return;
        setSessions(list);
        const activeSess = list.find((s) => s.isActive) || list[0];
        if (activeSess) {
          setSelectedSessionId(activeSess.id);
          setSelectedLookId(activeSess.looks[0]?.id || '');
        }
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });

    if (!hasLoadedPriorityRef.current) {
      hasLoadedPriorityRef.current = true;
      getLocalDbMeta<{ setup?: OnlineFulfilmentSetup }>(IDB_FULFILMENT_SETUP_KEY)
        .then((snap) => {
          if (active && snap?.setup?.storePriority && snap.setup.storePriority.length > 0) {
            setStorePriorityOrder(snap.setup.storePriority);
            return;
          }
          return fetchOnlineFulfilmentSetup(false).then((remoteSetup) => {
            if (active && remoteSetup?.storePriority && remoteSetup.storePriority.length > 0) {
              setStorePriorityOrder(remoteSetup.storePriority);
            }
          });
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, []);

  // Load Katalog photos once ONLY if local cache has zero items with photos
  useEffect(() => {
    if (hasAutoLoadedKatalogRef.current) return;
    const hasPhotosLocally = katalogBatches.some((b) => b.items.some((it) => Boolean(it.image_url)));
    if (hasPhotosLocally) {
      hasAutoLoadedKatalogRef.current = true;
      return;
    }
    hasAutoLoadedKatalogRef.current = true;
    setLoadingKatalogPhotos(true);
    loadKatalogBatches()
      .then((batches) => {
        if (Array.isArray(batches) && batches.length > 0) {
          setKatalogBatches(batches);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingKatalogPhotos(false));
  }, [katalogBatches]);

  const currentSession = useMemo(() => {
    if (sessions.length === 0) return null;
    return sessions.find((s) => s.id === selectedSessionId) || sessions.find((s) => s.isActive) || sessions[0];
  }, [sessions, selectedSessionId]);

  const currentLook = useMemo(() => {
    if (!currentSession || currentSession.looks.length === 0) return null;
    return currentSession.looks.find((l) => l.id === selectedLookId) || currentSession.looks[0];
  }, [currentSession, selectedLookId]);

  useEffect(() => {
    if (currentSession && !currentSession.looks.some((l) => l.id === selectedLookId)) {
      setSelectedLookId(currentSession.looks[0]?.id || '');
    }
  }, [currentSession, selectedLookId]);

  const persistSessions = useCallback(
    async (nextSessions: StudioStylingSession[], toastMsg?: string) => {
      setSavingSessions(true);
      setSessions(nextSessions);
      try {
        const saved = await saveStudioStylingSessions(
          nextSessions,
          session?.name || session?.username || 'Styling'
        );
        setSessions(saved);
        if (toastMsg) onShowToast(toastMsg, 'success');
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal menyimpan sesi Studio Mix & Match', 'error');
      } finally {
        setSavingSessions(false);
      }
    },
    [session, onShowToast]
  );

  // O(1) Master Product Lookup Maps
  const catalogSkuMap = useMemo(() => buildProductLookupMap(mergedCatalog), [mergedCatalog]);

  // 1. Index Katalog Produk (MURNI sebagai Referensi Foto)
  const { katalogPhotoBySkuMap, katalogPhotoByModelKeyMap, katalogBatchOptions } = useMemo(() => {
    const bySku = new Map<string, KatalogPhotoRef>();
    const byModel = new Map<string, KatalogPhotoRef>();
    const batchOpts: Array<{ id: string; name: string }> = [];

    katalogBatches.forEach((b) => {
      if (b.is_hidden) return;
      batchOpts.push({ id: b.id, name: b.name });
      b.items.forEach((it) => {
        if (!it.image_url) return;
        const refObj: KatalogPhotoRef = {
          imageUrl: it.image_url,
          batchId: b.id,
          batchName: b.name,
          nomor: it.nomor ? String(it.nomor).trim() : undefined,
        };
        if (it.kode_produk) {
          const kp = String(it.kode_produk).trim().toUpperCase();
          if (kp && !bySku.has(kp)) bySku.set(kp, refObj);
        }
        (it.variants || []).forEach((v) => {
          const s = String(v.sku || '').trim().toUpperCase();
          if (s && !bySku.has(s)) bySku.set(s, refObj);
        });

        const descRaw = String(it.deskripsi || '').trim();
        if (descRaw) {
          const k1 = normalizeModelRefKey(descRaw);
          if (k1 && !byModel.has(k1)) byModel.set(k1, refObj);
          const k2 = normalizeModelRefKey(stripSeriesPrefixForPhoto(descRaw));
          if (k2 && !byModel.has(k2)) byModel.set(k2, refObj);
          const { baseStyleKey } = extractBaseStyleAndColor(descRaw);
          if (baseStyleKey && !byModel.has(baseStyleKey)) byModel.set(baseStyleKey, refObj);
        }
      });
    });

    return {
      katalogPhotoBySkuMap: bySku,
      katalogPhotoByModelKeyMap: byModel,
      katalogBatchOptions: batchOpts,
    };
  }, [katalogBatches]);

  // 2. Group Master Produk SKU menjadi MasterStyleOption -> Warna -> Size (SKU Persis)
  const {
    productNameToMasterSkusMap,
    masterStyleOptions,
    masterStyleByKeyMap,
    styleKeyBySkuMap,
  } = useMemo(() => {
    const byName = new Map<string, ProductItem[]>();
    const styleAcc = new Map<
      string,
      {
        styleKey: string;
        baseStyle: string;
        slot: StudioMixMatchSlot;
        colorsMap: Map<string, MasterStyleColorGroup>;
        allSkus: Set<string>;
      }
    >();
    const skuToStyleKey = new Map<string, string>();

    for (let i = 0; i < mergedCatalog.length; i++) {
      const p = mergedCatalog[i];
      if (!p) continue;
      const sku = String(p.k || (p as any).sku || '').trim().toUpperCase();
      if (!sku || isCorruptedSku(sku)) continue;
      const rawName = cleanProductName(String(p.p || (p as any).nama_produk || p.n || '').trim());
      if (!rawName) continue;
      const nameKey = normalizeDisplayProductKey(rawName);
      if (!nameKey) continue;

      let nameList = byName.get(nameKey);
      if (!nameList) {
        nameList = [];
        byName.set(nameKey, nameList);
      }
      nameList.push(p);

      const sizeVal = resolveProductDisplaySize(sku, p.s || (p as any).size) || 'Default';
      const kat = String(p.kategori || p.category || p.c || '').trim();
      const { baseStyle, baseStyleKey, colorLabel } = extractBaseStyleAndColor(rawName);
      const styleKey = baseStyleKey || nameKey;
      const resolvedBaseStyle = baseStyle || rawName;

      skuToStyleKey.set(sku, styleKey);

      let stGroup = styleAcc.get(styleKey);
      if (!stGroup) {
        stGroup = {
          styleKey,
          baseStyle: resolvedBaseStyle,
          slot: resolveDisplayCategoryGroup(rawName, kat),
          colorsMap: new Map(),
          allSkus: new Set(),
        };
        styleAcc.set(styleKey, stGroup);
      } else if (stGroup.slot === 'Lainnya') {
        const nextSlot = resolveDisplayCategoryGroup(rawName, kat);
        if (nextSlot !== 'Lainnya') stGroup.slot = nextSlot;
      }

      stGroup.allSkus.add(sku);

      const colorKey = nameKey;
      let colorGroup = stGroup.colorsMap.get(colorKey);
      if (!colorGroup) {
        colorGroup = {
          colorKey,
          colorLabel: colorLabel || 'Default',
          productName: rawName,
          normalizedKey: nameKey,
          sizes: [],
        };
        stGroup.colorsMap.set(colorKey, colorGroup);
      }

      if (!colorGroup.sizes.some((sz) => sz.sku === sku)) {
        colorGroup.sizes.push({ sku, size: sizeVal, master: p });
      }
    }

    const stylesList: MasterStyleOption[] = [];
    const byStyleKey = new Map<string, MasterStyleOption>();

    styleAcc.forEach((acc) => {
      const colors = Array.from(acc.colorsMap.values())
        .map((c) => ({
          ...c,
          sizes: [...c.sizes].sort((a, b) => getSizeWeight(a.size) - getSizeWeight(b.size)),
        }))
        .sort((a, b) => a.colorLabel.localeCompare(b.colorLabel, undefined, { numeric: true }));

      const allSkus = Array.from(acc.allSkus);

      // Cari referensi foto dari Katalog Produk: prioritas SKU cocok, lalu nama model
      let photoRef: KatalogPhotoRef | undefined;
      for (let i = 0; i < allSkus.length; i++) {
        const ref = katalogPhotoBySkuMap.get(allSkus[i]);
        if (ref) {
          photoRef = ref;
          break;
        }
      }
      if (!photoRef) {
        photoRef =
          katalogPhotoByModelKeyMap.get(normalizeModelRefKey(acc.baseStyle)) ||
          katalogPhotoByModelKeyMap.get(normalizeModelRefKey(stripSeriesPrefixForPhoto(acc.baseStyle)));
      }

      const colorWords = colors.map((c) => c.colorLabel).join(' ');
      const searchBlob = `${acc.baseStyle} ${colorWords} ${photoRef?.batchName || ''} ${photoRef?.nomor || ''} ${acc.slot} ${allSkus.slice(0, 12).join(' ')}`.toLowerCase();

      const opt: MasterStyleOption = {
        styleKey: acc.styleKey,
        baseStyle: acc.baseStyle,
        slot: acc.slot,
        imageUrl: photoRef?.imageUrl,
        batchId: photoRef?.batchId,
        batchName: photoRef?.batchName,
        katalogNomor: photoRef?.nomor,
        colors,
        allSkus,
        searchBlob,
      };
      stylesList.push(opt);
      byStyleKey.set(acc.styleKey, opt);
    });

    stylesList.sort((a, b) => {
      const aHasImg = a.imageUrl ? 1 : 0;
      const bHasImg = b.imageUrl ? 1 : 0;
      if (aHasImg !== bHasImg) return bHasImg - aHasImg;
      return a.baseStyle.localeCompare(b.baseStyle, undefined, { numeric: true });
    });

    return {
      productNameToMasterSkusMap: byName,
      masterStyleOptions: stylesList,
      masterStyleByKeyMap: byStyleKey,
      styleKeyBySkuMap: skuToStyleKey,
    };
  }, [mergedCatalog, katalogPhotoBySkuMap, katalogPhotoByModelKeyMap]);

  const filteredStyleOptions = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    return masterStyleOptions
      .filter((opt) => {
        if (onlyWithPhoto && !opt.imageUrl) return false;
        if (batchFilter !== 'ALL' && opt.batchId !== batchFilter) return false;
        if (slotFilter !== 'ALL' && opt.slot !== slotFilter) return false;
        if (tokens.length > 0 && !tokens.every((t) => opt.searchBlob.includes(t))) return false;
        return true;
      })
      .slice(0, 80);
  }, [masterStyleOptions, deferredSearch, onlyWithPhoto, batchFilter, slotFilter]);

  // O(1) STUDIO channel stock BOTH by exact SKU AND by normalized product name
  const { studioStockBySkuMap, studioStockByProductMap } = useMemo(() => {
    const bySku = new Map<string, number>();
    const byProd = new Map<string, { qty: number; sizes: Array<{ size: string; qty: number }> }>();

    for (let i = 0; i < channelStocks.length; i++) {
      const cs = channelStocks[i];
      if (!cs) continue;
      const qty = Math.max(0, Number(cs.studioQty) || 0);
      if (qty <= 0) continue;
      const sku = String(cs.sku || '').trim().toUpperCase();
      if (sku) {
        bySku.set(sku, (bySku.get(sku) || 0) + qty);
      }

      const master = sku ? catalogSkuMap.get(sku) : undefined;
      const name = resolveProductName(sku, cs.produk || cs.nama_produk || '', master);
      const key = normalizeDisplayProductKey(name);
      if (!key) continue;
      const size = resolveProductDisplaySize(sku, cs.size, master?.s || (master?.size as string | undefined)) || 'Default';

      let entry = byProd.get(key);
      if (!entry) {
        entry = { qty: 0, sizes: [] };
        byProd.set(key, entry);
      }
      entry.qty += qty;
      const sz = entry.sizes.find((s) => s.size === size);
      if (sz) sz.qty += qty;
      else entry.sizes.push({ size, qty });
    }
    byProd.forEach((v) => v.sizes.sort((a, b) => getSizeWeight(a.size) - getSizeWeight(b.size)));
    return { studioStockBySkuMap: bySku, studioStockByProductMap: byProd };
  }, [channelStocks, catalogSkuMap]);

  // Deduplicated items across ALL looks in currentSession (SKU-exact for catalog items!)
  const sessionUniqueItems = useMemo(() => {
    if (!currentSession) return [];
    const map = new Map<
      string,
      {
        dedupKey: string;
        item: StudioStylingLookItem;
        usedInLooks: string[];
        neededQty: number;
      }
    >();

    currentSession.looks.forEach((look) => {
      const seenInThisLook = new Set<string>();
      look.items.forEach((it) => {
        const dk =
          it.source === 'custom'
            ? `custom::${it.productionCode || it.normalizedKey}`
            : it.sku
              ? `sku::${it.sku}`
              : `cat::${it.normalizedKey}`;
        const existing = map.get(dk);
        if (!existing) {
          map.set(dk, {
            dedupKey: dk,
            item: it,
            usedInLooks: [look.title],
            neededQty: 1,
          });
          seenInThisLook.add(dk);
        } else if (!seenInThisLook.has(dk)) {
          existing.usedInLooks.push(look.title);
          seenInThisLook.add(dk);
        }
      });
    });

    return Array.from(map.values());
  }, [currentSession]);

  // Collect SKUs needed for WH stock lookup (session items missing from STUDIO + active pickerStyle SKUs)
  const missingStudioSkus = useMemo(() => {
    if (!canViewWarehouseStock) return [] as string[];
    const skuSet = new Set<string>();

    sessionUniqueItems.forEach(({ item }) => {
      if (item.source === 'custom') return;
      if (item.sku) {
        if ((studioStockBySkuMap.get(item.sku) || 0) <= 0) {
          skuSet.add(item.sku);
        }
        return;
      }
      const studioQty = studioStockByProductMap.get(item.normalizedKey)?.qty || 0;
      if (studioQty > 0) return;
      const variants = productNameToMasterSkusMap.get(item.normalizedKey) || [];
      variants.forEach((v) => {
        const s = String(v.k || (v as any).sku || '').trim().toUpperCase();
        if (s) skuSet.add(s);
      });
    });

    if (pickerStyle) {
      pickerStyle.allSkus.forEach((s) => skuSet.add(s));
    }

    return Array.from(skuSet).sort();
  }, [
    canViewWarehouseStock,
    sessionUniqueItems,
    pickerStyle,
    studioStockBySkuMap,
    studioStockByProductMap,
    productNameToMasterSkusMap,
  ]);

  const missingStudioSkusSig = useMemo(() => missingStudioSkus.join('|'), [missingStudioSkus]);

  // Local-first WH stock load for active session & open variant picker
  useEffect(() => {
    if (!canViewWarehouseStock || !missingStudioSkusSig) return;
    if (lastFetchedWhSigRef.current === missingStudioSkusSig) return;
    lastFetchedWhSigRef.current = missingStudioSkusSig;

    let active = true;
    const skuSet = new Set(missingStudioSkus);
    const groupRowsBySku = (rows: StockRealtimeItem[]): Record<string, StockRealtimeItem[]> => {
      const grouped: Record<string, StockRealtimeItem[]> = {};
      rows.forEach((r) => {
        const s = String(r.sku || '').trim().toUpperCase();
        if (skuSet.has(s)) {
          if (!grouped[s]) grouped[s] = [];
          grouped[s].push(r);
        }
      });
      return grouped;
    };

    const resolveWh = async () => {
      const memCache = getMemoryStokFisikCache();
      if (memCache && memCache.length > 0) {
        if (active) setWhStockBySku((prev) => ({ ...prev, ...groupRowsBySku(memCache) }));
        return;
      }

      try {
        const idbRows = await getAllInventoryStocksFromLocalDb();
        if (idbRows && idbRows.length > 0) {
          if (active) setWhStockBySku((prev) => ({ ...prev, ...groupRowsBySku(idbRows) }));
          return;
        }
      } catch {}

      if (active) setLoadingWhStock(true);
      try {
        const fetched = await fetchStockForSkus(missingStudioSkus, { emitStockDelta: false });
        if (active && Array.isArray(fetched) && fetched.length > 0) {
          setWhStockBySku((prev) => ({ ...prev, ...groupRowsBySku(fetched) }));
        }
      } catch {} finally {
        if (active) setLoadingWhStock(false);
      }
    };
    void resolveWh();
    return () => {
      active = false;
    };
  }, [canViewWarehouseStock, missingStudioSkusSig, missingStudioSkus]);

  const getExactSkuWhAvailability = useCallback(
    (sku: string, fallbackName: string, fallbackSize: string) => {
      if (!canViewWarehouseStock || !sku) return null;
      const rows = whStockBySku[sku] || [];
      const sortedPool = sortLocationsByChannelStrategy(
        rows
          .map((r) => ({
            lokasi: String(r.lokasi || '').trim().toUpperCase(),
            qty: Number(r.sisa_stok || 0),
            area: r.area,
          }))
          .filter((r) => r.qty > 0 && r.lokasi && r.lokasi !== '-' && r.lokasi !== 'KOSONG'),
        'peminjaman'
      ).primaryLocs;
      const totalQty = sortedPool.reduce((sum, l) => sum + l.qty, 0);
      const bestLoc = sortedPool[0]?.lokasi || 'Warehouse';
      const bestPri = sortedPool[0]?.effectivePriority ?? 99;
      if (totalQty <= 0) return null;
      const master = catalogSkuMap.get(sku);
      return {
        totalQty,
        bestVariant: {
          sku,
          nama_produk: cleanProductName(master?.p || fallbackName),
          size: resolveProductDisplaySize(sku, master?.s || fallbackSize) || 'Default',
          qty: totalQty,
          bestLocation: bestLoc,
          bestPriority: bestPri,
        },
      };
    },
    [canViewWarehouseStock, whStockBySku, catalogSkuMap]
  );

  // Evaluate Rekap Kebutuhan 4 Buckets (SKU-Exact!)
  const evaluatedNeeds = useMemo(() => {
    return sessionUniqueItems.map(({ dedupKey, item, usedInLooks, neededQty }) => {
      if (item.source === 'custom') {
        return {
          dedupKey,
          item,
          usedInLooks,
          neededQty,
          bucket: 'custom_or_empty' as const,
          studioQty: 0,
          studioSizesSummary: '',
          whTotalQty: 0,
          bestWhVariant: null as {
            sku: string;
            nama_produk: string;
            size: string;
            qty: number;
            bestLocation: string;
            bestPriority: number;
          } | null,
          storeStocks: [] as Array<{ store: string; storeFullName: string; qty: number; isPriority: boolean; sku: string; size: string }>,
          otherSizeHint: '',
        };
      }

      // 1. Studio stock (SKU exact if available, else fallback product)
      let studioQty = 0;
      let studioSizesSummary = '';
      if (item.sku) {
        studioQty = studioStockBySkuMap.get(item.sku) || 0;
        if (studioQty > 0) {
          studioSizesSummary = `${item.preferredSize || 'Default'}: ${studioQty}`;
        }
      } else {
        const st = studioStockByProductMap.get(item.normalizedKey);
        studioQty = st?.qty || 0;
        studioSizesSummary = st?.sizes.map((s) => `${s.size}:${s.qty}`).join(', ') || '';
      }

      // 2. WH stock (SKU exact if available, else fallback product variants)
      let whTotalQty = 0;
      let bestWhVariant: {
        sku: string;
        nama_produk: string;
        size: string;
        qty: number;
        bestLocation: string;
        bestPriority: number;
      } | null = null;

      if (canViewWarehouseStock) {
        if (item.sku) {
          const exactWh = getExactSkuWhAvailability(item.sku, item.productName, item.preferredSize || 'Default');
          if (exactWh) {
            whTotalQty = exactWh.totalQty;
            bestWhVariant = exactWh.bestVariant;
          }
        } else {
          const variants = productNameToMasterSkusMap.get(item.normalizedKey) || [];
          variants.forEach((v) => {
            const vSku = String(v.k || (v as any).sku || '').trim().toUpperCase();
            const res = getExactSkuWhAvailability(vSku, v.p || item.productName, String(v.s || 'Default'));
            if (res) {
              whTotalQty += res.totalQty;
              if (
                !bestWhVariant ||
                res.bestVariant.bestPriority < bestWhVariant.bestPriority ||
                (res.bestVariant.bestPriority === bestWhVariant.bestPriority && res.totalQty > bestWhVariant.qty)
              ) {
                bestWhVariant = res.bestVariant;
              }
            }
          });
        }
      }

      // 3. Store stock (SKU exact if available, else aggregate product variants — diurutkan sesuai Urutan Prioritas Store)
      const storeStocks: Array<{ store: string; storeFullName: string; qty: number; isPriority: boolean; sku: string; size: string }> = [];
      if (item.sku) {
        const master = catalogSkuMap.get(item.sku);
        const perStores = extractStoreStockFromProduct(master, extraDealposBySku[item.sku], storePriorityOrder);
        perStores.forEach(({ store, storeFullName, qty, isPriority }) => {
          storeStocks.push({
            store,
            storeFullName,
            qty,
            isPriority,
            sku: item.sku!,
            size: item.preferredSize || resolveProductDisplaySize(item.sku!, master?.s) || 'Default',
          });
        });
      } else {
        const storeTotals = new Map<string, { store: string; storeFullName: string; qty: number; isPriority: boolean; sku: string; size: string }>();
        const variants = productNameToMasterSkusMap.get(item.normalizedKey) || [];
        variants.forEach((v) => {
          const vSku = String(v.k || (v as any).sku || '').trim().toUpperCase();
          extractStoreStockFromProduct(v, extraDealposBySku[vSku], storePriorityOrder).forEach(
            ({ store, storeFullName, qty, isPriority }) => {
              const prev = storeTotals.get(store);
              if (prev) prev.qty += qty;
              else storeTotals.set(store, { store, storeFullName, qty, isPriority, sku: vSku, size: String(v.s || 'Default') });
            }
          );
        });
        const priorityIdxMap = new Map(storePriorityOrder.map((s, idx) => [s.toUpperCase(), idx]));
        storeStocks.push(
          ...Array.from(storeTotals.values()).sort((a, b) => {
            const pa = priorityIdxMap.has(a.store) ? priorityIdxMap.get(a.store)! : 9999;
            const pb = priorityIdxMap.has(b.store) ? priorityIdxMap.get(b.store)! : 9999;
            if (pa !== pb) return pa - pb;
            return b.qty - a.qty;
          })
        );
      }

      let bucket: 'studio' | 'borrow_wh' | 'take_store' | 'custom_or_empty' = 'custom_or_empty';
      if (studioQty > 0) {
        bucket = 'studio';
      } else if (whTotalQty > 0 && bestWhVariant) {
        bucket = 'borrow_wh';
      } else if (storeStocks.length > 0) {
        bucket = 'take_store';
      } else {
        bucket = 'custom_or_empty';
      }

      // Hint jika SKU exact 0, apakah size lain di warna yang sama punya stok di Studio/WH
      let otherSizeHint = '';
      if (bucket === 'custom_or_empty' && item.sku) {
        const sameColorProduct = studioStockByProductMap.get(item.normalizedKey);
        if (sameColorProduct && sameColorProduct.qty > 0) {
          otherSizeHint = `Size lain ada di Studio: ${sameColorProduct.sizes.map((s) => `${s.size}(${s.qty})`).join(', ')}`;
        }
      }

      return {
        dedupKey,
        item,
        usedInLooks,
        neededQty,
        bucket,
        studioQty,
        studioSizesSummary,
        whTotalQty,
        bestWhVariant,
        storeStocks,
        otherSizeHint,
      };
    });
  }, [
    sessionUniqueItems,
    studioStockBySkuMap,
    studioStockByProductMap,
    canViewWarehouseStock,
    getExactSkuWhAvailability,
    productNameToMasterSkusMap,
    catalogSkuMap,
    extraDealposBySku,
    storePriorityOrder,
  ]);

  const buckets = useMemo(() => {
    return {
      studio: evaluatedNeeds.filter((n) => n.bucket === 'studio'),
      borrowWh: evaluatedNeeds.filter((n) => n.bucket === 'borrow_wh'),
      takeStore: evaluatedNeeds.filter((n) => n.bucket === 'take_store'),
      customOrEmpty: evaluatedNeeds.filter((n) => n.bucket === 'custom_or_empty'),
    };
  }, [evaluatedNeeds]);

  const evaluatedByDedupKey = useMemo(() => {
    const map = new Map<string, (typeof evaluatedNeeds)[number]>();
    evaluatedNeeds.forEach((n) => map.set(n.dedupKey, n));
    return map;
  }, [evaluatedNeeds]);

  const addOrUpdateCatalogItemInLook = async (params: {
    style: MasterStyleOption;
    color: MasterStyleColorGroup;
    variant: MasterStyleSizeVariant;
    notes?: string;
    customImageUrl?: string;
    replaceItemId?: string | null;
  }) => {
    if (!currentSession || !currentLook) return;
    const skuPhoto = katalogPhotoBySkuMap.get(params.variant.sku)?.imageUrl;
    const resolvedPhoto = params.customImageUrl || skuPhoto || params.style.imageUrl || undefined;

    if (params.replaceItemId) {
      const nextSessions = sessions.map((s) =>
        s.id !== currentSession.id
          ? s
          : {
              ...s,
              updatedAt: new Date().toISOString(),
              looks: s.looks.map((l) =>
                l.id !== currentLook.id
                  ? l
                  : {
                      ...l,
                      items: l.items.map((it) =>
                        it.id !== params.replaceItemId
                          ? it
                          : {
                              ...it,
                              productName: params.color.productName,
                              normalizedKey: params.color.normalizedKey,
                              baseStyle: params.style.baseStyle,
                              colorLabel: params.color.colorLabel,
                              sku: params.variant.sku,
                              preferredSize: params.variant.size,
                              imageUrl: resolvedPhoto || it.imageUrl,
                              notes: params.notes !== undefined ? params.notes : it.notes,
                            }
                      ),
                    }
              ),
            }
      );
      await persistSessions(
        nextSessions,
        `Varian diperbarui ke ${params.color.colorLabel} · Size ${params.variant.size}`
      );
      return;
    }

    const idx = currentLook.items.length;
    const newItem: StudioStylingLookItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: 'catalog',
      slot: params.style.slot,
      productName: params.color.productName,
      normalizedKey: params.color.normalizedKey,
      baseStyle: params.style.baseStyle,
      colorLabel: params.color.colorLabel,
      sku: params.variant.sku,
      preferredSize: params.variant.size,
      imageUrl: resolvedPhoto,
      catalogBatchName: params.style.batchName || undefined,
      notes: params.notes?.trim() || undefined,
      canvasX: (idx % 3) * 205 + 16,
      canvasY: Math.floor(idx / 3) * 265 + 16,
      canvasWidth: 186,
      canvasZ: idx + 1,
      addedAt: new Date().toISOString(),
      addedBy: session?.name || session?.username,
    };

    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== currentLook.id ? l : { ...l, items: [...l.items, newItem] }
            ),
          }
    );
    await persistSessions(
      nextSessions,
      `"${params.color.productName}" (${params.variant.size}) ditambahkan ke ${currentLook.title}`
    );
  };

  // Open Variant Picker when clicking a Master Style card
  const handleSelectStyleFromPicker = async (style: MasterStyleOption) => {
    if (style.colors.length === 1 && style.colors[0].sizes.length === 1) {
      await addOrUpdateCatalogItemInLook({
        style,
        color: style.colors[0],
        variant: style.colors[0].sizes[0],
      });
      return;
    }

    // Pilih warna & size default yang paling siap (Studio > default pertama)
    let defaultColorIdx = 0;
    let defaultSku = style.colors[0]?.sizes[0]?.sku || '';
    for (let ci = 0; ci < style.colors.length; ci++) {
      const foundStudio = style.colors[ci].sizes.find((sz) => (studioStockBySkuMap.get(sz.sku) || 0) > 0);
      if (foundStudio) {
        defaultColorIdx = ci;
        defaultSku = foundStudio.sku;
        break;
      }
    }

    setEditingLookItemId(null);
    setPickerStyle(style);
    setPickerColorIdx(defaultColorIdx);
    setPickerSku(defaultSku);
    setPickerNotes('');
    setPickerCustomImageUrl('');
  };

  // Reopen Variant Picker to change Color/Size on an existing Look card
  const handleEditLookItemVariant = (item: StudioStylingLookItem, lookId?: string) => {
    if (lookId && lookId !== selectedLookId) {
      setSelectedLookId(lookId);
    }
    const styleKey =
      (item.sku ? styleKeyBySkuMap.get(item.sku) : undefined) ||
      (item.baseStyle ? normalizeDisplayProductKey(item.baseStyle) : undefined) ||
      extractBaseStyleAndColor(item.productName).baseStyleKey;
    const styleOpt = masterStyleByKeyMap.get(styleKey);
    if (!styleOpt) {
      onShowToast('Model ini tidak ditemukan di Master Produk untuk ubah warna/size.', 'warning');
      return;
    }

    let cIdx = styleOpt.colors.findIndex((c) => c.normalizedKey === item.normalizedKey);
    if (cIdx === -1) cIdx = 0;
    const matchedSize =
      styleOpt.colors[cIdx].sizes.find((sz) => sz.sku === item.sku) || styleOpt.colors[cIdx].sizes[0];

    setEditingLookItemId(item.id);
    setPickerStyle(styleOpt);
    setPickerColorIdx(cIdx);
    setPickerSku(matchedSize?.sku || '');
    setPickerNotes(item.notes || '');
    setPickerCustomImageUrl(item.imageUrl || '');
  };

  const handlePickerCustomImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !pickerStyle) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = String(reader.result || '');
      if (!raw.startsWith('data:image')) return;
      setUploadingPickerImg(true);
      try {
        const res = await uploadStylingCustomImageToGdrive(
          raw,
          pickerSku || pickerStyle.baseStyle,
          currentSession?.name || 'StudioStyling'
        );
        if (res.success && res.url) {
          setPickerCustomImageUrl(res.url);
          onShowToast('Foto pribadi terunggah ke Google Drive', 'success');
        } else {
          onShowToast(res.error || 'Upload foto gagal', 'error');
        }
      } finally {
        setUploadingPickerImg(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmVariantPicker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickerStyle || uploadingPickerImg) return;
    const colorGroup = pickerStyle.colors[pickerColorIdx] || pickerStyle.colors[0];
    if (!colorGroup) return;
    const variant = colorGroup.sizes.find((sz) => sz.sku === pickerSku) || colorGroup.sizes[0];
    if (!variant) return;

    const targetStyle = pickerStyle;
    const replaceId = editingLookItemId;
    const notesVal = pickerNotes;
    const customImg = pickerCustomImageUrl;
    setPickerStyle(null);
    setEditingLookItemId(null);
    setPickerCustomImageUrl('');

    await addOrUpdateCatalogItemInLook({
      style: targetStyle,
      color: colorGroup,
      variant,
      notes: notesVal,
      customImageUrl: customImg || undefined,
      replaceItemId: replaceId,
    });
  };

  // Upload/Ganti Foto Manual (Google Drive) langsung dari Kartu Look manapun
  const handleTriggerCardPhotoUpload = (lookId: string, item: StudioStylingLookItem) => {
    cardPhotoTargetRef.current = { lookId, item };
    cardPhotoInputRef.current?.click();
  };

  const handleCardPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = cardPhotoTargetRef.current;
    if (!file || !target || !currentSession) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl.startsWith('data:image')) return;
      setUploadingCardItemId(target.item.id);
      try {
        const res = await uploadStylingCustomImageToGdrive(
          rawDataUrl,
          target.item.sku || target.item.productionCode || target.item.productName,
          currentSession.name
        );
        if (res.success && res.url) {
          const nextSessions = sessions.map((s) =>
            s.id !== currentSession.id
              ? s
              : {
                  ...s,
                  updatedAt: new Date().toISOString(),
                  looks: s.looks.map((l) =>
                    l.id !== target.lookId
                      ? l
                      : {
                          ...l,
                          items: l.items.map((it) =>
                            it.id === target.item.id ? { ...it, imageUrl: res.url } : it
                          ),
                        }
                  ),
                }
          );
          await persistSessions(nextSessions, 'Foto produk diperbarui & disimpan ke Google Drive');
        } else {
          onShowToast(res.error || 'Gagal mengupload foto ke Google Drive', 'error');
        }
      } finally {
        setUploadingCardItemId(null);
      }
    };
    reader.readAsDataURL(file);
  };

  // Duplicate item in same Look & Copy item to another Look
  const handleDuplicateLookItem = async (lookId: string, item: StudioStylingLookItem) => {
    if (!currentSession) return;
    const lookObj = currentSession.looks.find((l) => l.id === lookId);
    const maxZ = lookObj ? lookObj.items.reduce((m, it, i) => Math.max(m, it.canvasZ ?? i + 1), 1) : 1;
    const clone: StudioStylingLookItem = {
      ...item,
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      canvasX: (item.canvasX ?? 20) + 28,
      canvasY: (item.canvasY ?? 20) + 28,
      canvasZ: maxZ + 1,
      addedAt: new Date().toISOString(),
      addedBy: session?.name || session?.username,
    };
    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== lookId ? l : { ...l, items: [...l.items, clone] }
            ),
          }
    );
    setSelectedCanvasItemId(clone.id);
    await persistSessions(nextSessions, `"${item.productName}" diduplikat`);
  };

  const handleCopyItemToLook = async (item: StudioStylingLookItem, targetLookId: string) => {
    if (!currentSession) return;
    const targetLook = currentSession.looks.find((l) => l.id === targetLookId);
    if (!targetLook) return;
    const idx = targetLook.items.length;
    const clone: StudioStylingLookItem = {
      ...item,
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      canvasX: (idx % 3) * 205 + 16,
      canvasY: Math.floor(idx / 3) * 265 + 16,
      canvasWidth: item.canvasWidth ?? 186,
      canvasZ: idx + 1,
      addedAt: new Date().toISOString(),
      addedBy: session?.name || session?.username,
    };
    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== targetLookId ? l : { ...l, items: [...l.items, clone] }
            ),
          }
    );
    setCopyToLookTargetItem(null);
    setCopySourceLookId(null);
    await persistSessions(nextSessions, `"${item.productName}" disalin ke ${targetLook.title}`);
  };

  // Kanban Drag-Drop Move or Copy between Look columns
  const handleMoveOrCopyKanbanItem = async (
    sourceLookId: string,
    itemId: string,
    targetLookId: string,
    mode: 'move' | 'copy'
  ) => {
    if (!currentSession) return;
    const sourceLook = currentSession.looks.find((l) => l.id === sourceLookId);
    const targetLook = currentSession.looks.find((l) => l.id === targetLookId);
    const sourceItem = sourceLook?.items.find((it) => it.id === itemId);
    if (!sourceLook || !targetLook || !sourceItem) return;

    if (mode === 'move' && sourceLookId === targetLookId) return;

    const targetIdx = targetLook.items.length;
    const clonedOrMoved: StudioStylingLookItem = {
      ...sourceItem,
      id:
        mode === 'copy'
          ? `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : sourceItem.id,
      canvasX: (targetIdx % 3) * 205 + 16,
      canvasY: Math.floor(targetIdx / 3) * 265 + 16,
      canvasWidth: sourceItem.canvasWidth ?? 186,
      canvasZ: targetIdx + 1,
      addedAt: mode === 'copy' ? new Date().toISOString() : sourceItem.addedAt,
      addedBy: session?.name || session?.username,
    };

    const nextSessions = sessions.map((s) => {
      if (s.id !== currentSession.id) return s;
      return {
        ...s,
        updatedAt: new Date().toISOString(),
        looks: s.looks.map((l) => {
          if (mode === 'move' && l.id === sourceLookId) {
            return { ...l, items: l.items.filter((it) => it.id !== itemId) };
          }
          if (l.id === targetLookId) {
            return { ...l, items: [...l.items, clonedOrMoved] };
          }
          return l;
        }),
      };
    });

    await persistSessions(
      nextSessions,
      mode === 'copy'
        ? `"${sourceItem.productName}" disalin ke ${targetLook.title}`
        : `"${sourceItem.productName}" dipindah ke ${targetLook.title}`
    );
  };

  // Drag-Drop or Pick User's Own Photo onto Look -> GDrive upload + assign Master SKU or Produk Baru
  const handleOpenDroppedPhotoModal = (targetLookId: string, file: File) => {
    if (!file.type.startsWith('image/')) {
      onShowToast('File harus berupa gambar (JPG/PNG/WEBP)', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = String(reader.result || '');
      if (!raw.startsWith('data:image')) return;

      const defaultStyle = masterStyleOptions[0] || null;
      const defaultColor = defaultStyle?.colors[0];
      const defaultSize = defaultColor?.sizes[0];
      const rawTitleGuess = cleanProductName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));

      setDroppedPhotoState({
        targetLookId,
        previewDataUrl: raw,
        gdriveUrl: '',
        uploading: true,
        assignTab: 'master',
        masterSearch: '',
        selectedStyle: defaultStyle,
        selectedColorIdx: 0,
        selectedSku: defaultSize?.sku || '',
        customProdCode: '',
        customName: rawTitleGuess,
        customSlot: 'Atasan',
        customSize: '',
        customNotes: '',
      });

      try {
        const res = await uploadStylingCustomImageToGdrive(
          raw,
          file.name.replace(/\.[^.]+$/, '') || 'StudioLook',
          currentSession?.name || 'StudioStyling'
        );
        if (res.success && res.url) {
          setDroppedPhotoState((prev) =>
            prev ? { ...prev, gdriveUrl: res.url!, uploading: false } : null
          );
          onShowToast('Foto siap & tersimpan di Google Drive', 'success');
        } else {
          setDroppedPhotoState((prev) => (prev ? { ...prev, uploading: false } : null));
          onShowToast(res.error || 'Gagal mengupload foto ke Google Drive', 'error');
        }
      } catch {
        setDroppedPhotoState((prev) => (prev ? { ...prev, uploading: false } : null));
        onShowToast('Gagal mengupload foto ke Google Drive', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDropPhotoFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = dropPhotoTargetLookRef.current || currentLook?.id || '';
    if (!file || !targetId) return;
    handleOpenDroppedPhotoModal(targetId, file);
  };

  const filteredDroppedModalStyles = useMemo(() => {
    if (!droppedPhotoState) return [] as MasterStyleOption[];
    const q = droppedPhotoState.masterSearch.trim().toLowerCase();
    if (!q) return masterStyleOptions.slice(0, 24);
    const tokens = q.split(/\s+/).filter(Boolean);
    return masterStyleOptions
      .filter((opt) => tokens.every((tk) => opt.searchBlob.includes(tk)))
      .slice(0, 24);
  }, [droppedPhotoState, masterStyleOptions]);

  const handleConfirmDroppedPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!droppedPhotoState || !currentSession) return;
    if (droppedPhotoState.uploading) {
      onShowToast('Tunggu upload foto ke Google Drive selesai dulu', 'info');
      return;
    }

    const targetLook = currentSession.looks.find((l) => l.id === droppedPhotoState.targetLookId);
    if (!targetLook) return;

    let newItem: StudioStylingLookItem | null = null;
    if (droppedPhotoState.assignTab === 'master') {
      const style = droppedPhotoState.selectedStyle;
      const colorGroup = style?.colors[droppedPhotoState.selectedColorIdx] || style?.colors[0];
      const variant =
        colorGroup?.sizes.find((sz) => sz.sku === droppedPhotoState.selectedSku) ||
        colorGroup?.sizes[0];
      if (!style || !colorGroup || !variant) {
        onShowToast('Pilih produk Master, warna, dan size terlebih dahulu', 'warning');
        return;
      }
      const nextIdx = targetLook.items.length;
      newItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        source: 'catalog',
        slot: style.slot,
        productName: colorGroup.productName,
        normalizedKey: colorGroup.normalizedKey,
        baseStyle: style.baseStyle,
        colorLabel: colorGroup.colorLabel,
        sku: variant.sku,
        imageUrl: droppedPhotoState.gdriveUrl || style.imageUrl || undefined,
        catalogBatchName: style.batchName,
        preferredSize: variant.size,
        notes: droppedPhotoState.customNotes.trim() || undefined,
        canvasX: (nextIdx % 3) * 205 + 16,
        canvasY: Math.floor(nextIdx / 3) * 265 + 16,
        canvasWidth: 186,
        canvasZ: nextIdx + 1,
        addedAt: new Date().toISOString(),
        addedBy: session?.name || session?.username,
      };
    } else {
      const cleanName = cleanProductName(droppedPhotoState.customName.trim());
      if (!cleanName) {
        onShowToast('Isi nama produk baru terlebih dahulu', 'warning');
        return;
      }
      const nextIdx = targetLook.items.length;
      newItem = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        source: 'custom',
        slot: droppedPhotoState.customSlot,
        productName: cleanName,
        normalizedKey: normalizeDisplayProductKey(cleanName),
        productionCode: droppedPhotoState.customProdCode.trim().toUpperCase() || undefined,
        imageUrl: droppedPhotoState.gdriveUrl || undefined,
        preferredSize: droppedPhotoState.customSize.trim() || undefined,
        notes: droppedPhotoState.customNotes.trim() || undefined,
        canvasX: (nextIdx % 3) * 205 + 16,
        canvasY: Math.floor(nextIdx / 3) * 265 + 16,
        canvasWidth: 186,
        canvasZ: nextIdx + 1,
        addedAt: new Date().toISOString(),
        addedBy: session?.name || session?.username,
      };
    }

    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== targetLook.id ? l : { ...l, items: [...l.items, newItem!] }
            ),
          }
    );

    const addedName = newItem.productName;
    setDroppedPhotoState(null);
    await persistSessions(nextSessions, `"${addedName}" dimasukkan ke ${targetLook.title}`);
  };

  // Global Ctrl+V Paste Image / Screenshot handler (works on Look columns, Board, Picker Modal & Custom Product Modal)
  const pasteImageHandlerRef = useRef<(e: ClipboardEvent) => void>(() => {});
  pasteImageHandlerRef.current = (e: ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    let imgFile: File | null = null;
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        imgFile = item.getAsFile();
        if (imgFile) break;
      }
    }
    if (!imgFile) {
      const files = Array.from(e.clipboardData?.files || []);
      imgFile = files.find((f) => f.type.startsWith('image/')) || null;
    }
    if (!imgFile) return;

    e.preventDefault();

    if (pickerStyle) {
      const reader = new FileReader();
      reader.onload = async () => {
        const raw = String(reader.result || '');
        if (!raw.startsWith('data:image')) return;
        setUploadingPickerImg(true);
        try {
          const res = await uploadStylingCustomImageToGdrive(
            raw,
            pickerSku || pickerStyle.baseStyle,
            currentSession?.name || 'StudioStyling'
          );
          if (res.success && res.url) {
            setPickerCustomImageUrl(res.url);
            onShowToast('Foto dari clipboard tersimpan di Google Drive', 'success');
          } else {
            onShowToast(res.error || 'Upload foto clipboard gagal', 'error');
          }
        } finally {
          setUploadingPickerImg(false);
        }
      };
      reader.readAsDataURL(imgFile);
      return;
    }

    if (customModalOpen) {
      const reader = new FileReader();
      reader.onload = async () => {
        const raw = String(reader.result || '');
        if (!raw.startsWith('data:image')) return;
        setCustomPreviewDataUrl(raw);
        setUploadingCustomImg(true);
        try {
          const res = await uploadStylingCustomImageToGdrive(
            raw,
            customProdCode || customName || 'CustomStyling',
            currentSession?.name || 'StudioStyling'
          );
          if (res.success && res.url) {
            setCustomGdriveUrl(res.url);
            onShowToast('Foto dari clipboard tersimpan di Google Drive', 'success');
          } else {
            onShowToast(res.error || 'Upload foto clipboard gagal', 'error');
          }
        } finally {
          setUploadingCustomImg(false);
        }
      };
      reader.readAsDataURL(imgFile);
      return;
    }

    const targetLookId = droppedPhotoState?.targetLookId || currentLook?.id;
    if (subView === 'board' && targetLookId) {
      handleOpenDroppedPhotoModal(targetLookId, imgFile);
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      pasteImageHandlerRef.current(e);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // Free-Style Canvas layout & pointer interactions
  const handleUpdateLookCanvasMeta = async (
    lookId: string,
    patch: Partial<Pick<StudioStylingLook, 'layoutMode' | 'canvasBg'>>
  ) => {
    if (!currentSession) return;
    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) => (l.id !== lookId ? l : { ...l, ...patch })),
          }
    );
    await persistSessions(nextSessions);
  };

  const handleUpdateCanvasItemLayout = async (
    lookId: string,
    itemId: string,
    patch: Partial<Pick<StudioStylingLookItem, 'canvasX' | 'canvasY' | 'canvasWidth' | 'canvasZ'>>
  ) => {
    if (!currentSession) return;
    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== lookId
                ? l
                : {
                    ...l,
                    items: l.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
                  }
            ),
          }
    );
    await persistSessions(nextSessions);
  };

  const handleTidyFreestyleLayout = async () => {
    if (!currentSession || !currentLook) return;
    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== currentLook.id
                ? l
                : {
                    ...l,
                    items: l.items.map((it, idx) => ({
                      ...it,
                      canvasX: (idx % 3) * 205 + 16,
                      canvasY: Math.floor(idx / 3) * 270 + 16,
                      canvasWidth: 186,
                      canvasZ: idx + 1,
                    })),
                  }
            ),
          }
    );
    await persistSessions(nextSessions, 'Posisi kanvas dirapikan otomatis');
  };

  const handleStartCanvasPointer = (
    e: React.PointerEvent,
    lookId: string,
    item: StudioStylingLookItem,
    idx: number,
    action: 'move' | 'resize'
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedCanvasItemId(item.id);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initX = item.canvasX ?? (idx % 3) * 205 + 16;
    const initY = item.canvasY ?? Math.floor(idx / 3) * 270 + 16;
    const initW = item.canvasWidth ?? 186;
    const maxCanvasW = Math.max(320, (freestyleCanvasRef.current?.clientWidth || 720) - 20);

    let latestX = initX;
    let latestY = initY;
    let latestW = initW;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      if (action === 'move') {
        latestX = Math.max(6, Math.min(maxCanvasW - initW, Math.round(initX + dx)));
        latestY = Math.max(6, Math.round(initY + dy));
      } else {
        latestW = Math.max(128, Math.min(340, Math.round(initW + dx)));
      }
      setDragPatch({ itemId: item.id, x: latestX, y: latestY, width: latestW });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDragPatch(null);
      const lookObj = currentSession?.looks.find((l) => l.id === lookId);
      const maxZ = lookObj ? lookObj.items.reduce((m, it, i) => Math.max(m, it.canvasZ ?? i + 1), 1) : 1;
      const nextZ = item.canvasZ && item.canvasZ >= maxZ ? item.canvasZ : maxZ + 1;
      void handleUpdateCanvasItemLayout(lookId, item.id, {
        canvasX: latestX,
        canvasY: latestY,
        canvasWidth: latestW,
        canvasZ: nextZ,
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRemoveItemFromLook = async (lookId: string, itemId: string) => {
    if (!currentSession) return;
    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== lookId ? l : { ...l, items: l.items.filter((it) => it.id !== itemId) }
            ),
          }
    );
    await persistSessions(nextSessions);
  };

  const handleUpdateLookItemField = async (
    lookId: string,
    itemId: string,
    patch: Partial<Pick<StudioStylingLookItem, 'preferredSize' | 'notes'>>
  ) => {
    if (!currentSession) return;
    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== lookId
                ? l
                : {
                    ...l,
                    items: l.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
                  }
            ),
          }
    );
    await persistSessions(nextSessions);
  };

  // Look management
  const handleAddLook = async () => {
    if (!currentSession) return;
    const newLook = createDefaultStudioLook(currentSession.looks.length + 1);
    const nextSessions = sessions.map((s) =>
      s.id === currentSession.id
        ? { ...s, looks: [...s.looks, newLook], updatedAt: new Date().toISOString() }
        : s
    );
    setSelectedLookId(newLook.id);
    await persistSessions(nextSessions, `${newLook.title} dibuat`);
  };

  const handleDeleteLook = async (lookId: string) => {
    if (!currentSession) return;
    if (currentSession.looks.length <= 1) {
      onShowToast('Minimal harus ada 1 Look di dalam sesi styling.', 'warning');
      return;
    }
    const nextLooks = currentSession.looks.filter((l) => l.id !== lookId);
    const nextSessions = sessions.map((s) =>
      s.id === currentSession.id
        ? { ...s, looks: nextLooks, updatedAt: new Date().toISOString() }
        : s
    );
    if (selectedLookId === lookId) {
      setSelectedLookId(nextLooks[0]?.id || '');
    }
    await persistSessions(nextSessions, 'Look berhasil dihapus');
  };

  const handleSaveLookTitle = async () => {
    if (!currentSession || !editingLookId) return;
    const clean = lookTitleDraft.trim();
    if (!clean) return;
    const nextSessions = sessions.map((s) =>
      s.id === currentSession.id
        ? {
            ...s,
            looks: s.looks.map((l) => (l.id === editingLookId ? { ...l, title: clean } : l)),
            updatedAt: new Date().toISOString(),
          }
        : s
    );
    setEditingLookId(null);
    await persistSessions(nextSessions);
  };

  // Session management
  const handleSubmitSessionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sessionNameDraft.trim();
    if (!cleanName) return;
    const now = new Date().toISOString();

    if (sessionModalMode === 'create') {
      const newSess: StudioStylingSession = {
        id: `styling-${Date.now()}`,
        name: cleanName,
        shootDate: sessionDateDraft || now.slice(0, 10),
        isActive: false,
        looks: [createDefaultStudioLook(1)],
        createdAt: now,
        updatedAt: now,
        updatedBy: session?.name || session?.username,
      };
      setSelectedSessionId(newSess.id);
      setSelectedLookId(newSess.looks[0].id);
      setSessionModalMode(null);
      await persistSessions([newSess, ...sessions], `Sesi "${cleanName}" dibuat`);
    } else if (sessionModalMode === 'rename' && currentSession) {
      const next = sessions.map((s) =>
        s.id === currentSession.id
          ? { ...s, name: cleanName, shootDate: sessionDateDraft || s.shootDate, updatedAt: now }
          : s
      );
      setSessionModalMode(null);
      await persistSessions(next, 'Sesi styling diperbarui');
    }
  };

  // Custom Non-SKU Photo File Selection -> Compress & Upload to Google Drive
  const handleCustomImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl.startsWith('data:image')) return;
      setCustomPreviewDataUrl(rawDataUrl);
      setUploadingCustomImg(true);
      try {
        const res = await uploadStylingCustomImageToGdrive(
          rawDataUrl,
          customName || customProdCode || 'CustomStyling',
          currentSession?.name || 'StudioStyling'
        );
        if (res.success && res.url) {
          setCustomGdriveUrl(res.url);
          onShowToast('Foto berhasil diupload ke Google Drive', 'success');
        } else {
          setCustomGdriveUrl('');
          onShowToast(res.error || 'Upload ke Google Drive gagal', 'error');
        }
      } finally {
        setUploadingCustomImg(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitCustomProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSession || !currentLook) return;
    const cleanName = customName.trim();
    if (!cleanName) {
      onShowToast('Isi nama produk terlebih dahulu', 'warning');
      return;
    }
    if (uploadingCustomImg) {
      onShowToast('Tunggu proses upload foto ke Google Drive selesai', 'info');
      return;
    }

    const newItem: StudioStylingLookItem = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: 'custom',
      slot: customSlot,
      productName: cleanName,
      normalizedKey: normalizeDisplayProductKey(cleanName),
      productionCode: customProdCode.trim().toUpperCase() || undefined,
      imageUrl: customGdriveUrl || undefined,
      preferredSize: customSize.trim() || undefined,
      notes: customNotes.trim() || undefined,
      addedAt: new Date().toISOString(),
      addedBy: session?.name || session?.username,
    };

    const nextSessions = sessions.map((s) =>
      s.id !== currentSession.id
        ? s
        : {
            ...s,
            updatedAt: new Date().toISOString(),
            looks: s.looks.map((l) =>
              l.id !== currentLook.id ? l : { ...l, items: [...l.items, newItem] }
            ),
          }
    );

    setCustomModalOpen(false);
    setCustomName('');
    setCustomProdCode('');
    setCustomSize('');
    setCustomNotes('');
    setCustomPreviewDataUrl('');
    setCustomGdriveUrl('');
    await persistSessions(nextSessions, `"${cleanName}" ditambahkan ke ${currentLook.title}`);
  };

  // On-demand DealPOS Store Refresh ONLY for missing items (Studio=0 & WH=0)
  const handleRefreshStoreStocks = async () => {
    const targetSkus = new Set<string>();
    evaluatedNeeds
      .filter((n) => n.item.source === 'catalog' && n.studioQty === 0 && n.whTotalQty === 0)
      .forEach((n) => {
        if (n.item.sku) {
          targetSkus.add(n.item.sku);
        } else {
          (productNameToMasterSkusMap.get(n.item.normalizedKey) || []).forEach((m) => {
            const sku = String(m.k || (m as any).sku || '').trim().toUpperCase();
            if (sku) targetSkus.add(sku);
          });
        }
      });

    const skuList = Array.from(targetSkus).sort();
    if (skuList.length === 0) {
      onShowToast('Tidak ada produk yang perlu dicek ke stok Store saat ini', 'info');
      return;
    }

    const sig = skuList.join('|');
    if (lastFetchedDpSigRef.current === sig && Object.keys(extraDealposBySku).length > 0) {
      onShowToast('Stok Store untuk produk tersebut sudah terbaru', 'info');
      return;
    }

    setLoadingStoreStock(true);
    try {
      const dpMap = await fetchMasterProductDealposChannelsBySkus(skuList);
      lastFetchedDpSigRef.current = sig;
      setExtraDealposBySku((prev) => ({ ...prev, ...dpMap }));
      onShowToast(`Berhasil memperbarui stok Store untuk ${skuList.length} SKU`, 'success');
    } catch {
      onShowToast('Gagal memuat stok Store terbaru', 'error');
    } finally {
      setLoadingStoreStock(false);
    }
  };

  const handleReloadKatalogPhotos = async () => {
    setLoadingKatalogPhotos(true);
    try {
      const batches = await loadKatalogBatches();
      setKatalogBatches(batches);
      onShowToast('Referensi foto katalog berhasil diperbarui', 'success');
    } catch {
      onShowToast('Gagal memuat ulang foto katalog', 'error');
    } finally {
      setLoadingKatalogPhotos(false);
    }
  };

  // Borrow exact selected SKU+Size to Cart (with Shared-SKU qty reminder if used in multiple Looks)
  const submitBorrowPayloadToCart = (
    items: Array<{ sku: string; nama_produk: string; size: string; lokasi: string; qty: number }>
  ) => {
    const clean = items.filter((it) => it.qty > 0);
    if (clean.length === 0) return;
    onAddProductsToBorrowCart(clean, `Studio Mix & Match (${currentSession?.name || 'Styling'})`);
  };

  const handleBorrowWhSingle = (need: (typeof evaluatedNeeds)[number]) => {
    const best = need.bestWhVariant;
    if (!best) return;
    const lookCount = need.usedInLooks.length;
    if (lookCount > 1) {
      setBorrowReminderModal({
        title: 'Konfirmasi Jumlah Pinjam',
        items: [
          {
            sku: best.sku,
            nama_produk: best.nama_produk,
            size: best.size,
            lokasi: best.bestLocation,
            qty: 1,
            lookTitles: need.usedInLooks,
            lookCount,
            whStock: need.whTotalQty,
          },
        ],
      });
      return;
    }
    submitBorrowPayloadToCart([
      {
        sku: best.sku,
        nama_produk: best.nama_produk,
        size: best.size,
        lokasi: best.bestLocation,
        qty: 1,
      },
    ]);
  };

  const handleBorrowWhAll = () => {
    if (buckets.borrowWh.length === 0) {
      onShowToast('Tidak ada produk yang siap dipinjam dari Gudang Utama', 'info');
      return;
    }
    const mergedMap = new Map<
      string,
      {
        sku: string;
        nama_produk: string;
        size: string;
        lokasi: string;
        qty: number;
        lookTitles: string[];
        lookCount: number;
        whStock: number;
      }
    >();

    buckets.borrowWh.forEach((n) => {
      const best = n.bestWhVariant;
      if (!best) return;
      const existing = mergedMap.get(best.sku);
      if (existing) {
        const unionLooks = Array.from(new Set([...existing.lookTitles, ...n.usedInLooks]));
        existing.lookTitles = unionLooks;
        existing.lookCount = unionLooks.length;
      } else {
        mergedMap.set(best.sku, {
          sku: best.sku,
          nama_produk: best.nama_produk,
          size: best.size,
          lokasi: best.bestLocation,
          qty: 1,
          lookTitles: [...n.usedInLooks],
          lookCount: n.usedInLooks.length,
          whStock: n.whTotalQty,
        });
      }
    });

    const list = Array.from(mergedMap.values());
    if (list.length === 0) return;

    if (list.some((it) => it.lookCount > 1)) {
      setBorrowReminderModal({
        title: 'Produk Dipakai di Beberapa Look',
        items: list,
      });
      return;
    }

    submitBorrowPayloadToCart(
      list.map(({ sku, nama_produk, size, lokasi, qty }) => ({
        sku,
        nama_produk,
        size,
        lokasi,
        qty,
      }))
    );
  };

  const handleCopyStorePullList = async () => {
    if (buckets.takeStore.length === 0) {
      onShowToast('Tidak ada item yang perlu diambil dari Store', 'info');
      return;
    }
    const lines = buckets.takeStore.map((n, idx) => {
      const storesText = n.storeStocks
        .slice(0, 4)
        .map((s) => `${s.store} (${s.qty})`)
        .join(', ');
      const sizeStr = n.item.preferredSize ? ` [${n.item.preferredSize}]` : '';
      const skuStr = n.item.sku ? ` (${n.item.sku})` : '';
      return `${idx + 1}. [${n.item.slot}] ${n.item.productName}${sizeStr}${skuStr} — ${n.usedInLooks.join(', ')} → Store: ${storesText}`;
    });
    const txt = `Daftar Tarikan Store — Studio Mix & Match (${currentSession?.name || 'Styling'})\n\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(txt);
      onShowToast('Daftar tarikan Store disalin ke clipboard', 'success');
    } catch {
      onShowToast('Gagal menyalin daftar tarikan Store', 'error');
    }
  };

  const handleExportStorePullCsv = () => {
    if (buckets.takeStore.length === 0) {
      onShowToast('Tidak ada item yang perlu diambil dari Store', 'info');
      return;
    }
    const rowsCsv: string[][] = [['Kategori', 'SKU', 'Nama Produk', 'Size', 'Dipakai Di', 'Stok Tersedia di Store']];
    buckets.takeStore.forEach((n) => {
      rowsCsv.push([
        n.item.slot,
        n.item.sku || '',
        n.item.productName,
        n.item.preferredSize || '',
        n.usedInLooks.join('; '),
        n.storeStocks.map((s) => `${s.store}:${s.qty}`).join('; '),
      ]);
    });
    const csvStr = rowsCsv
      .map((cols) => cols.map((c) => `"${String(c || '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarikan_store_mixmatch_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Printable A4 Lookbook
  const handlePrintLookbook = () => {
    if (!currentSession) return;
    const w = window.open('', '_blank', 'width=960,height=740');
    if (!w) {
      onShowToast('Pop-up cetak diblokir browser. Izinkan pop-up untuk mencetak Lookbook.', 'warning');
      return;
    }

    const looksHtml = currentSession.looks
      .map((look) => {
        const cards = sortLookItemsTopToBottom(look.items)
          .map(
            (it) => `
            <div class="card">
              ${
                it.imageUrl
                  ? `<img src="${escapeHtml(it.imageUrl)}" alt="${escapeHtml(it.productName)}" />`
                  : `<div class="no-img">${escapeHtml(it.slot)}</div>`
              }
              <div class="c-meta">
                <div class="c-slot">${escapeHtml(it.slot)}${it.productionCode ? ` · ${escapeHtml(it.productionCode)}` : ''}</div>
                <div class="c-name">${escapeHtml(it.productName)}</div>
                ${it.sku || it.preferredSize ? `<div class="c-sub">${it.preferredSize ? `Size: ${escapeHtml(it.preferredSize)}` : ''}${it.sku ? ` · ${escapeHtml(it.sku)}` : ''}</div>` : ''}
                ${it.notes ? `<div class="c-sub">${escapeHtml(it.notes)}</div>` : ''}
              </div>
            </div>
          `
          )
          .join('');
        return `
          <div class="look-box">
            <div class="look-head">
              <h2>${escapeHtml(look.title)} (${look.items.length} item)</h2>
              ${look.notes ? `<p class="look-note">${escapeHtml(look.notes)}</p>` : ''}
            </div>
            <div class="grid">${cards || '<div class="empty">Belum ada item.</div>'}</div>
          </div>
        `;
      })
      .join('');

    const rekapRows = evaluatedNeeds
      .map((n, idx) => {
        const statusLabel =
          n.bucket === 'studio'
            ? `Ada di Studio (${n.studioQty} pcs)`
            : n.bucket === 'borrow_wh'
              ? `Pinjam Gudang (${n.whTotalQty} pcs)`
              : n.bucket === 'take_store'
                ? `Ambil Store (${n.storeStocks.slice(0, 3).map((s) => `${s.store}:${s.qty}`).join(', ')})`
                : n.item.source === 'custom'
                  ? `Produk Baru (${n.item.productionCode || 'Non-SKU'})`
                  : 'Kosong / Perlu Pengganti';
        return `
          <tr>
            <td>${idx + 1}</td>
            <td style="font-family:monospace;">${escapeHtml(n.item.sku || n.item.productionCode || '-')}</td>
            <td>${escapeHtml(n.item.productName)}</td>
            <td>${escapeHtml(n.item.preferredSize || '-')}</td>
            <td>${escapeHtml(n.usedInLooks.join(', '))}</td>
            <td><strong>${escapeHtml(statusLabel)}</strong></td>
          </tr>
        `;
      })
      .join('');

    w.document.open();
    w.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Lookbook Styling — ${escapeHtml(currentSession.name)}</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 11px; margin: 0; }
            .top { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-end; }
            h1 { margin: 0; font-size: 16px; }
            .look-box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; margin-bottom: 12px; page-break-inside: avoid; }
            .look-head h2 { margin: 0; font-size: 13px; }
            .look-note { margin: 3px 0 0; color: #475569; font-size: 10px; }
            .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 8px; }
            .card { border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; }
            .card img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; background: #f8fafc; }
            .no-img { width: 100%; aspect-ratio: 3 / 4; display: flex; align-items: center; justify-content: center; background: #f1f5f9; color: #64748b; font-weight: 700; }
            .c-meta { padding: 5px; }
            .c-slot { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #4f46e5; }
            .c-name { font-size: 10.5px; font-weight: 700; margin-top: 2px; }
            .c-sub { font-size: 9.5px; color: #475569; margin-top: 2px; font-family: monospace; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
            th { background: #f8fafc; font-size: 10px; text-transform: uppercase; }
          </style>
        </head>
        <body>
          <div class="top">
            <div>
              <h1>LOOKBOOK STUDIO MIX &amp; MATCH — ${escapeHtml(currentSession.name)}</h1>
              <div>Tanggal Shoot: ${escapeHtml(currentSession.shootDate || '-')} · Total Look: ${currentSession.looks.length} · Total Varian Unik: ${evaluatedNeeds.length}</div>
            </div>
          </div>
          ${looksHtml}
          <h3>Rekap Kebutuhan Produk</h3>
          <table>
            <thead>
              <tr><th>#</th><th>SKU / Kode</th><th>Produk</th><th>Size</th><th>Dipakai Di</th><th>Status &amp; Sumber Stok</th></tr>
            </thead>
            <tbody>${rekapRows}</tbody>
          </table>
        </body>
      </html>
    `);
    w.document.close();
    setTimeout(() => {
      try {
        w.focus();
        w.print();
      } catch {}
    }, 300);
  };

  return (
    <div className="space-y-3">
      {/* Header Bar (Anti-Collision Flexbox) */}
      <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="min-w-[230px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Studio Mix &amp; Match</span>
              </h3>
              {savingSessions && (
                <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Menyimpan...</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih model dari Master Produk (dengan referensi foto Katalog), tentukan <strong>Warna &amp; Size (SKU)</strong>, atau tambah produk baru (kode produksi), lalu rekap stok Studio, Gudang &amp; Store.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setCustomModalOpen(true)}
              className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>+ Produk Baru (Non-SKU)</span>
            </button>

            <button
              type="button"
              onClick={handlePrintLookbook}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cetak Lookbook</span>
            </button>

            <button
              type="button"
              onClick={handleReloadKatalogPhotos}
              disabled={loadingKatalogPhotos || loadingChannelStock}
              className="h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
              title="Muat ulang referensi foto katalog & sesi"
            >
              <RefreshCw className={`w-4 h-4 ${loadingKatalogPhotos || loadingSessions ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Session Selector + Sub-View Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[220px]">
            <select
              value={currentSession?.id || ''}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 min-w-[200px]"
              aria-label="Pilih sesi styling"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.looks.length} Look)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setSessionNameDraft('');
                setSessionDateDraft(new Date().toISOString().slice(0, 10));
                setSessionModalMode('create');
              }}
              className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-indigo-600" />
              <span>Sesi Baru</span>
            </button>
            {currentSession && (
              <button
                type="button"
                onClick={() => {
                  setSessionNameDraft(currentSession.name);
                  setSessionDateDraft(currentSession.shootDate || new Date().toISOString().slice(0, 10));
                  setSessionModalMode('rename');
                }}
                className="h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                title="Ubah nama sesi"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setSubView('board')}
              className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                subView === 'board'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Papan Mix &amp; Match
            </button>
            <button
              type="button"
              onClick={() => setSubView('rekap')}
              className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                subView === 'rekap'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Rekap Kebutuhan ({evaluatedNeeds.length})
            </button>
          </div>
        </div>
      </div>

      {subView === 'board' ? (
        <>
          {/* Mobile Tab Switcher (Catalog vs Look Canvas) */}
          <div className="lg:hidden inline-flex w-full rounded-xl bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 p-1">
            <button
              type="button"
              onClick={() => setMobileBoardTab('look')}
              className={`flex-1 h-9 rounded-lg text-xs font-bold cursor-pointer ${
                mobileBoardTab === 'look'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Papan Look ({currentLook?.items.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setMobileBoardTab('catalog')}
              className={`flex-1 h-9 rounded-lg text-xs font-bold cursor-pointer ${
                mobileBoardTab === 'catalog'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Pilih Master Produk
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            {/* LEFT PANEL: Master Produk Picker (Foto Katalog sebagai Referensi) */}
            <div
              className={`${
                showDesktopCatalogPicker
                  ? boardDisplayMode === 'kanban'
                    ? 'lg:col-span-4'
                    : 'lg:col-span-5'
                  : 'lg:hidden'
              } bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-3 ${
                mobileBoardTab === 'catalog' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Cari nama produk, warna, nomor katalog, atau SKU..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={batchFilter}
                    onChange={(e) => setBatchFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex-1 min-w-[120px]"
                    aria-label="Filter batch katalog"
                  >
                    <option value="ALL">Semua Referensi Katalog</option>
                    {katalogBatchOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={slotFilter}
                    onChange={(e) => setSlotFilter(e.target.value as 'ALL' | StudioMixMatchSlot)}
                    className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    aria-label="Filter kategori"
                  >
                    <option value="ALL">Semua Kategori</option>
                    {STUDIO_MIXMATCH_SLOT_ORDER.map((sl) => (
                      <option key={sl} value={sl}>
                        {sl}
                      </option>
                    ))}
                  </select>

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer px-2 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                    <input
                      type="checkbox"
                      checked={onlyWithPhoto}
                      onChange={(e) => setOnlyWithPhoto(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-indigo-600"
                    />
                    <span>Ada Foto</span>
                  </label>
                </div>
              </div>

              {/* Master Style Cards Grid (Photo from Katalog Reference) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2 max-h-[64vh] overflow-y-auto pr-0.5">
                {filteredStyleOptions.map((opt) => (
                  <button
                    key={opt.styleKey}
                    type="button"
                    onClick={() => handleSelectStyleFromPicker(opt)}
                    className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-indigo-400 dark:hover:border-indigo-600 overflow-hidden transition-all cursor-pointer flex flex-col"
                    title={`Pilih warna & size untuk "${opt.baseStyle}"`}
                  >
                    <div className="relative aspect-[3/4] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      {opt.imageUrl ? (
                        <img
                          src={opt.imageUrl}
                          alt={opt.baseStyle}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center text-slate-400">
                          <Package className="w-6 h-6 mb-1 opacity-60" />
                          <span className="text-[10px] font-semibold">{opt.slot}</span>
                        </div>
                      )}
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9.5px] font-bold">
                        {opt.slot}
                      </span>
                      <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-white/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-100 text-[9.5px] font-bold shadow-xs">
                        {opt.colors.length} warna
                      </span>
                      <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm opacity-90 group-hover:opacity-100">
                        <Plus className="w-3.5 h-3.5" />
                      </span>
                    </div>
                    <div className="p-2 flex-1 flex flex-col justify-between">
                      <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                        {opt.baseStyle}
                      </div>
                      <div className="text-[9.5px] text-slate-400 truncate mt-1">
                        {opt.batchName ? `Ref: ${opt.batchName}` : `${opt.allSkus.length} SKU Master`}
                      </div>
                    </div>
                  </button>
                ))}
                {filteredStyleOptions.length === 0 && (
                  <div className="col-span-full py-10 text-center text-xs text-slate-500">
                    Tidak ada model Master Produk yang cocok. Coba ubah filter atau klik <strong>+ Produk Baru (Non-SKU)</strong>.
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT PANEL: Look Canvas (Kanban | Grid | Free-Style) */}
            <div
              className={`${
                showDesktopCatalogPicker
                  ? boardDisplayMode === 'kanban'
                    ? 'lg:col-span-8'
                    : 'lg:col-span-7'
                  : 'lg:col-span-12'
              } bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 space-y-3 ${
                mobileBoardTab === 'look' ? 'block' : 'hidden lg:block'
              }`}
            >
              {/* Look Tabs Strip & Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 min-w-[200px]">
                  <button
                    type="button"
                    onClick={() => setShowDesktopCatalogPicker((v) => !v)}
                    className="hidden lg:inline-flex h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 items-center gap-1 whitespace-nowrap cursor-pointer"
                    title={showDesktopCatalogPicker ? 'Sembunyikan panel pilih produk agar papan Kanban lebih luas' : 'Tampilkan panel pilih produk'}
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>{showDesktopCatalogPicker ? 'Lebarkan' : 'Katalog'}</span>
                  </button>
                  {boardDisplayMode !== 'kanban' &&
                    (currentSession?.looks || []).map((look) => {
                      const active = look.id === currentLook?.id;
                      return (
                        <button
                          key={look.id}
                          type="button"
                          onClick={() => setSelectedLookId(look.id)}
                          className={`h-9 px-3 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer transition-colors ${
                            active
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {look.title} ({look.items.length})
                        </button>
                      );
                    })}
                  <button
                    type="button"
                    onClick={handleAddLook}
                    className="h-9 px-2.5 rounded-xl border border-dashed border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Look</span>
                  </button>
                </div>

                {currentLook && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {boardDisplayMode === 'kanban' && (
                      <div
                        className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700"
                        title="Mode saat menyeret kartu antar Look (atau tahan tombol Alt untuk menyalin)"
                      >
                        <button
                          type="button"
                          onClick={() => setKanbanDragMode('move')}
                          className={`h-7 px-2 rounded-md text-[11px] font-bold cursor-pointer ${
                            kanbanDragMode === 'move'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Geser: Pindah
                        </button>
                        <button
                          type="button"
                          onClick={() => setKanbanDragMode('copy')}
                          className={`h-7 px-2 rounded-md text-[11px] font-bold cursor-pointer ${
                            kanbanDragMode === 'copy'
                              ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Geser: Salin
                        </button>
                      </div>
                    )}

                    {/* Switch Kanban vs Grid vs Free-Style Canvas */}
                    <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setBoardDisplayMode('kanban')}
                        className={`h-7 px-2 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                          boardDisplayMode === 'kanban'
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Columns3 className="w-3 h-3" />
                        <span>Kanban</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBoardDisplayMode('grid');
                          handleUpdateLookCanvasMeta(currentLook.id, { layoutMode: 'grid' });
                        }}
                        className={`h-7 px-2 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                          boardDisplayMode === 'grid'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <LayoutGrid className="w-3 h-3" />
                        <span>Grid</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBoardDisplayMode('freestyle');
                          handleUpdateLookCanvasMeta(currentLook.id, { layoutMode: 'freestyle' });
                        }}
                        className={`h-7 px-2 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                          boardDisplayMode === 'freestyle'
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Move className="w-3 h-3" />
                        <span>Free-Style</span>
                      </button>
                    </div>

                    {boardDisplayMode !== 'kanban' && (
                      <>
                        {editingLookId === currentLook.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={lookTitleDraft}
                              onChange={(e) => setLookTitleDraft(e.target.value)}
                              className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-32"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={handleSaveLookTitle}
                              className="h-8 px-2 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLookId(currentLook.id);
                              setLookTitleDraft(currentLook.title);
                            }}
                            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 flex items-center justify-center cursor-pointer"
                            title="Ubah nama Look"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(currentSession?.looks.length || 0) > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteLook(currentLook.id)}
                            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                            title="Hapus Look ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Hidden shared file inputs for photo upload */}
              <input
                ref={cardPhotoInputRef}
                type="file"
                accept="image/*"
                onChange={handleCardPhotoFileChange}
                className="hidden"
              />
              <input
                ref={dropPhotoFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleDropPhotoFileInputChange}
                className="hidden"
              />

              {/* Outfit Collage: Kanban Mode vs Grid Mode vs Free-Style Moodboard Canvas */}
              {boardDisplayMode === 'kanban' ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 px-1">
                    <span>
                      Urutan otomatis <strong className="text-slate-700 dark:text-slate-200">Atas → Bawah</strong> (Atasan di atas Bawahan) · Tarik kartu antar Look untuk pindah, atau{' '}
                      <strong className="text-indigo-600 dark:text-indigo-400">Salin</strong> / tahan <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">Alt</kbd>.
                    </span>
                    <span>Klik judul Look agar produk Master masuk ke Look tersebut.</span>
                  </div>

                  <div className="flex gap-3 overflow-x-auto pb-2 items-start">
                    {(currentSession?.looks || []).map((look) => {
                      const isTargetLook = look.id === currentLook?.id;
                      const isDragHovered = dragOverLookId === look.id;
                      const orderedItems = sortLookItemsTopToBottom(look.items);

                      return (
                        <div
                          key={look.id}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverLookId !== look.id) setDragOverLookId(look.id);
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                              setDragOverLookId((prev) => (prev === look.id ? null : prev));
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverLookId(null);
                            const files = Array.from(e.dataTransfer.files || []).filter((f) =>
                              f.type.startsWith('image/')
                            );
                            if (files.length > 0) {
                              handleOpenDroppedPhotoModal(look.id, files[0]);
                              return;
                            }
                            if (draggingKanbanItem) {
                              const mode: 'move' | 'copy' =
                                e.altKey || e.ctrlKey || kanbanDragMode === 'copy'
                                  ? 'copy'
                                  : 'move';
                              void handleMoveOrCopyKanbanItem(
                                draggingKanbanItem.sourceLookId,
                                draggingKanbanItem.itemId,
                                look.id,
                                mode
                              );
                              setDraggingKanbanItem(null);
                            }
                          }}
                          className={`w-[265px] sm:w-[285px] shrink-0 rounded-2xl border transition-all flex flex-col ${
                            isDragHovered
                              ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-950/30'
                              : isTargetLook
                                ? 'border-indigo-400 dark:border-indigo-600 bg-slate-50/80 dark:bg-slate-900/70 shadow-xs'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40'
                          }`}
                        >
                          {/* Kanban Look Header */}
                          <div className="px-3 py-2.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-1.5">
                            {editingLookId === look.id ? (
                              <div className="flex items-center gap-1 flex-1 min-w-0">
                                <input
                                  type="text"
                                  value={lookTitleDraft}
                                  onChange={(e) => setLookTitleDraft(e.target.value)}
                                  className="h-7 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs flex-1 min-w-0"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={handleSaveLookTitle}
                                  className="h-7 px-2 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer shrink-0"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSelectedLookId(look.id)}
                                className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                                title="Jadikan Look aktif saat memilih produk"
                              >
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    isTargetLook ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-600'
                                  }`}
                                />
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {look.title}
                                </span>
                                <span className="text-[10.5px] font-semibold px-1.5 py-0.2 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                                  {look.items.length}
                                </span>
                              </button>
                            )}

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  dropPhotoTargetLookRef.current = look.id;
                                  dropPhotoFileInputRef.current?.click();
                                }}
                                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-400 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                                title="Upload atau drop foto sendiri ke Look ini"
                              >
                                <Upload className="w-3 h-3 text-indigo-600" />
                                <span>Foto</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLookId(look.id);
                                  setLookTitleDraft(look.title);
                                }}
                                className="h-7 w-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
                                title="Ubah nama Look"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              {(currentSession?.looks.length || 0) > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLook(look.id)}
                                  className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                                  title="Hapus Look"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Vertical Atas -> Bawah Outfit Stack */}
                          <div className="p-2.5 space-y-2">
                            {orderedItems.length === 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  dropPhotoTargetLookRef.current = look.id;
                                  dropPhotoFileInputRef.current?.click();
                                }}
                                className="w-full py-8 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1.5 hover:border-indigo-400 cursor-pointer"
                              >
                                <ImagePlus className="w-6 h-6 text-slate-400 mx-auto" />
                                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                  Tarik foto atau produk ke {look.title}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  Klik untuk upload atau tekan Ctrl+V tempel screenshot
                                </div>
                              </button>
                            ) : (
                              orderedItems.map((it) => {
                                const dk =
                                  it.source === 'custom'
                                    ? `custom::${it.productionCode || it.normalizedKey}`
                                    : it.sku
                                      ? `sku::${it.sku}`
                                      : `cat::${it.normalizedKey}`;
                                const evalNeed = evaluatedByDedupKey.get(dk);

                                return (
                                  <div
                                    key={it.id}
                                    draggable
                                    onDragStart={(e) => {
                                      setDraggingKanbanItem({ sourceLookId: look.id, itemId: it.id });
                                      e.dataTransfer.effectAllowed = 'copyMove';
                                      try {
                                        e.dataTransfer.setData('text/plain', it.id);
                                      } catch {}
                                    }}
                                    onDragEnd={() => {
                                      setDraggingKanbanItem(null);
                                      setDragOverLookId(null);
                                    }}
                                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131d31] overflow-hidden shadow-2xs hover:border-indigo-400 transition-colors cursor-grab active:cursor-grabbing"
                                  >
                                    {/* Tall Vertical Silhouette Photo */}
                                    <div className="relative h-44 bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                      {it.imageUrl ? (
                                        <img
                                          src={it.imageUrl}
                                          alt={it.productName}
                                          draggable={false}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <div className="w-full h-full flex flex-col items-center justify-center p-2 text-slate-400">
                                          <Package className="w-7 h-7 mb-1 opacity-60" />
                                          <span className="text-[10px] font-semibold">{it.slot}</span>
                                        </div>
                                      )}
                                      <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/85 text-white text-[9.5px] font-bold inline-flex items-center gap-1">
                                        <GripVertical className="w-2.5 h-2.5 opacity-75" />
                                        {it.slot}
                                      </span>
                                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => handleTriggerCardPhotoUpload(look.id, it)}
                                          disabled={uploadingCardItemId === it.id}
                                          className="w-6 h-6 rounded-full bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow cursor-pointer"
                                          title="Upload / Ganti foto"
                                        >
                                          {uploadingCardItemId === it.id ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : (
                                            <Camera className="w-3 h-3" />
                                          )}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setCopySourceLookId(look.id);
                                            setCopyToLookTargetItem(it);
                                          }}
                                          className="w-6 h-6 rounded-full bg-white/95 dark:bg-slate-900/95 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow cursor-pointer"
                                          title="Salin ke Look lain"
                                        >
                                          <Copy className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveItemFromLook(look.id, it.id)}
                                          className="w-6 h-6 rounded-full bg-white/95 dark:bg-slate-900/95 text-rose-600 flex items-center justify-center shadow cursor-pointer"
                                          title="Hapus dari Look"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>

                                    <div className="p-2 space-y-1.5">
                                      <div className="text-[11.5px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                                        {it.productName}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {it.colorLabel && it.colorLabel !== 'Default' && (
                                          <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[9.5px] font-semibold">
                                            {it.colorLabel}
                                          </span>
                                        )}
                                        {it.preferredSize && (
                                          <span className="px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[9.5px] font-bold">
                                            {it.preferredSize}
                                          </span>
                                        )}
                                        {it.sku && (
                                          <span className="text-[9.5px] font-mono text-slate-500">
                                            {it.sku}
                                          </span>
                                        )}
                                        {it.source === 'custom' && (
                                          <span className="px-1.5 py-0.2 rounded bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 text-[9.5px] font-mono font-bold">
                                            {it.productionCode || 'NON-SKU'}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-1">
                                        {evalNeed?.bucket === 'studio' ? (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                            <CheckCircle2 className="w-2.5 h-2.5" />
                                            Studio ({evalNeed.studioQty})
                                          </span>
                                        ) : evalNeed?.bucket === 'borrow_wh' ? (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                                            <ShoppingBag className="w-2.5 h-2.5" />
                                            Pinjam WH ({evalNeed.whTotalQty})
                                          </span>
                                        ) : evalNeed?.bucket === 'take_store' ? (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                            <Store className="w-2.5 h-2.5" />
                                            Store: {evalNeed.storeStocks[0]?.store}
                                          </span>
                                        ) : it.source === 'custom' ? (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                            Produk Baru
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                                            Stok Kosong
                                          </span>
                                        )}

                                        {it.source === 'catalog' && (
                                          <button
                                            type="button"
                                            onClick={() => handleEditLookItemVariant(it, look.id)}
                                            className="px-1.5 h-6 rounded border border-slate-200 dark:border-slate-700 text-[9.5px] font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                                          >
                                            Warna/Size
                                          </button>
                                        )}
                                      </div>

                                      <input
                                        type="text"
                                        defaultValue={it.notes || ''}
                                        onBlur={(e) => {
                                          const nextVal = e.target.value.trim();
                                          if (nextVal !== (it.notes || '')) {
                                            void handleUpdateLookItemField(look.id, it.id, { notes: nextVal });
                                          }
                                        }}
                                        placeholder="Catatan styling..."
                                        className="w-full h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-[10.5px] text-slate-700 dark:text-slate-200"
                                      />
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Add New Look Kanban Column */}
                    <button
                      type="button"
                      onClick={handleAddLook}
                      className="w-[150px] min-h-[220px] shrink-0 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 text-slate-500 hover:text-indigo-600 dark:text-slate-400 flex flex-col items-center justify-center gap-2 p-4 cursor-pointer transition-colors"
                    >
                      <Plus className="w-6 h-6" />
                      <span className="text-xs font-bold">Tambah Look</span>
                    </button>
                  </div>
                </div>
              ) : !currentLook || currentLook.items.length === 0 ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const files = Array.from(e.dataTransfer.files || []).filter((f) =>
                      f.type.startsWith('image/')
                    );
                    if (files.length > 0 && currentLook) {
                      handleOpenDroppedPhotoModal(currentLook.id, files[0]);
                    }
                  }}
                  className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2.5"
                >
                  <Sparkles className="w-7 h-7 text-indigo-400 mx-auto" />
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {currentLook?.title || 'Look 1'} masih kosong
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                    Klik produk Master di sebelah kiri, seret foto langsung ke kotak ini, atau upload foto sendiri untuk membuat kombinasi outfit.
                  </p>
                  {currentLook && (
                    <button
                      type="button"
                      onClick={() => {
                        dropPhotoTargetLookRef.current = currentLook.id;
                        dropPhotoFileInputRef.current?.click();
                      }}
                      className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-indigo-600 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Foto ke {currentLook.title}</span>
                    </button>
                  )}
                </div>
              ) : boardDisplayMode === 'freestyle' ? (
                <div className="space-y-2">
                  {/* Free-Style Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-[11px]">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      Tarik kartu untuk menggeser bebas · Tarik sudut kanan-bawah untuk ubah ukuran.
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'white', label: 'Putih' },
                          { id: 'dots', label: 'Grid Titik' },
                          { id: 'cream', label: 'Krem Studio' },
                        ] as Array<{ id: 'white' | 'dots' | 'cream'; label: string }>
                      ).map((bg) => (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => handleUpdateLookCanvasMeta(currentLook.id, { canvasBg: bg.id })}
                          className={`px-2 py-1 rounded-lg border font-semibold cursor-pointer ${
                            (currentLook.canvasBg || 'white') === bg.id
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {bg.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleTidyFreestyleLayout}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                      >
                        Rapikan
                      </button>
                    </div>
                  </div>

                  {/* Interactive Free-Style Canvas */}
                  {(() => {
                    const maxBottom = currentLook.items.reduce((maxY, it, i) => {
                      const eff = dragPatch?.itemId === it.id ? dragPatch : null;
                      const y = eff ? eff.y : it.canvasY ?? Math.floor(i / 3) * 270 + 16;
                      return Math.max(maxY, y + 320);
                    }, 560);
                    const bgMode = currentLook.canvasBg || 'white';
                    const bgClass =
                      bgMode === 'cream'
                        ? 'bg-[#faf7f2] dark:bg-slate-900'
                        : bgMode === 'dots'
                          ? 'bg-slate-50 dark:bg-slate-950 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px]'
                          : 'bg-white dark:bg-slate-950';

                    return (
                      <div
                        ref={freestyleCanvasRef}
                        onClick={() => setSelectedCanvasItemId(null)}
                        style={{ height: `${maxBottom}px` }}
                        className={`relative w-full rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto overflow-y-hidden select-none ${bgClass}`}
                      >
                        {currentLook.items.map((it, idx) => {
                          const eff = dragPatch?.itemId === it.id ? dragPatch : null;
                          const posX = eff ? eff.x : it.canvasX ?? (idx % 3) * 205 + 16;
                          const posY = eff ? eff.y : it.canvasY ?? Math.floor(idx / 3) * 270 + 16;
                          const cardW = eff ? eff.width : it.canvasWidth ?? 186;
                          const cardZ = it.canvasZ ?? idx + 1;
                          const isSelected = selectedCanvasItemId === it.id;
                          const dk =
                            it.source === 'custom'
                              ? `custom::${it.productionCode || it.normalizedKey}`
                              : it.sku
                                ? `sku::${it.sku}`
                                : `cat::${it.normalizedKey}`;
                          const evalNeed = evaluatedByDedupKey.get(dk);

                          return (
                            <div
                              key={it.id}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedCanvasItemId(it.id);
                              }}
                              style={{
                                left: `${posX}px`,
                                top: `${posY}px`,
                                width: `${cardW}px`,
                                zIndex: cardZ,
                              }}
                              className={`absolute rounded-2xl border bg-white dark:bg-slate-900 shadow-md transition-shadow flex flex-col overflow-hidden ${
                                isSelected
                                  ? 'border-indigo-500 ring-2 ring-indigo-500/30 shadow-xl'
                                  : 'border-slate-200 dark:border-slate-700 hover:shadow-lg'
                              }`}
                            >
                              {/* Drag Handle + Mini Action Strip */}
                              <div
                                onPointerDown={(ev) => handleStartCanvasPointer(ev, currentLook.id, it, idx, 'move')}
                                className="px-2 py-1.5 bg-slate-50/90 dark:bg-slate-800/90 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between gap-1 cursor-grab active:cursor-grabbing touch-none"
                                title="Tarik untuk geser posisi"
                              >
                                <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-slate-600 dark:text-slate-300 truncate">
                                  <Move className="w-3 h-3 text-indigo-500 shrink-0" />
                                  <span>{it.slot}</span>
                                </span>
                                <div
                                  className="flex items-center gap-0.5 shrink-0"
                                  onPointerDown={(ev) => ev.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleTriggerCardPhotoUpload(currentLook.id, it)}
                                    disabled={uploadingCardItemId === it.id}
                                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                    title="Upload / Ganti foto (Google Drive)"
                                  >
                                    {uploadingCardItemId === it.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Camera className="w-3 h-3" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateLookItem(currentLook.id, it)}
                                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                    title="Duplikat di Look ini"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                  {(currentSession?.looks.length || 0) > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCopySourceLookId(currentLook.id);
                                        setCopyToLookTargetItem(it);
                                      }}
                                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400 cursor-pointer"
                                      title="Salin ke Look lain"
                                    >
                                      <FolderPlus className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveItemFromLook(currentLook.id, it.id)}
                                    className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                                    title="Hapus"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              {/* Image Surface */}
                              <div
                                onPointerDown={(ev) => handleStartCanvasPointer(ev, currentLook.id, it, idx, 'move')}
                                className="relative aspect-[3/4] w-full bg-slate-100 dark:bg-slate-800 cursor-grab active:cursor-grabbing touch-none overflow-hidden"
                              >
                                {it.imageUrl ? (
                                  <img
                                    src={it.imageUrl}
                                    alt={it.productName}
                                    draggable={false}
                                    className="w-full h-full object-cover pointer-events-none"
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center p-2 text-slate-400">
                                    <Package className="w-6 h-6 mb-1 opacity-60" />
                                    <span className="text-[10px] font-semibold">Klik ikon kamera untuk upload foto</span>
                                  </div>
                                )}
                              </div>

                              {/* Compact Caption + Quick Scale & Layer Controls */}
                              <div className="p-2 space-y-1 text-[10.5px]">
                                <div className="font-bold text-slate-900 dark:text-white leading-tight line-clamp-2">
                                  {it.productName}
                                </div>
                                <div className="flex flex-wrap items-center gap-1">
                                  {it.preferredSize && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[9.5px] font-bold">
                                      {it.preferredSize}
                                    </span>
                                  )}
                                  {evalNeed?.bucket === 'studio' ? (
                                    <span className="text-[9.5px] font-bold text-emerald-600">Studio ({evalNeed.studioQty})</span>
                                  ) : evalNeed?.bucket === 'borrow_wh' ? (
                                    <span className="text-[9.5px] font-bold text-indigo-600">WH ({evalNeed.whTotalQty})</span>
                                  ) : evalNeed?.bucket === 'take_store' ? (
                                    <span className="text-[9.5px] font-bold text-amber-600">Store: {evalNeed.storeStocks[0]?.store}</span>
                                  ) : null}
                                </div>

                                {isSelected && (
                                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateCanvasItemLayout(currentLook.id, it.id, {
                                            canvasWidth: Math.max(128, cardW - 22),
                                          })
                                        }
                                        className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                                        title="Perkecil"
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateCanvasItemLayout(currentLook.id, it.id, {
                                            canvasWidth: Math.min(340, cardW + 22),
                                          })
                                        }
                                        className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                                        title="Perbesar"
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateCanvasItemLayout(currentLook.id, it.id, {
                                            canvasZ: Math.max(1, cardZ - 1),
                                          })
                                        }
                                        className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                                        title="Mundurkan layer"
                                      >
                                        <ArrowDown className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateCanvasItemLayout(currentLook.id, it.id, {
                                            canvasZ: cardZ + 1,
                                          })
                                        }
                                        className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                                        title="Majukan layer"
                                      >
                                        <ArrowUp className="w-3 h-3" />
                                      </button>
                                    </div>
                                    {it.source === 'catalog' && (
                                      <button
                                        type="button"
                                        onClick={() => handleEditLookItemVariant(it)}
                                        className="px-1.5 h-6 rounded border border-slate-200 dark:border-slate-700 text-[9.5px] font-semibold text-indigo-600 cursor-pointer"
                                      >
                                        Warna/Size
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Bottom-Right Drag Resize Handle */}
                              <div
                                onPointerDown={(ev) => handleStartCanvasPointer(ev, currentLook.id, it, idx, 'resize')}
                                className="absolute bottom-0 right-0 w-5 h-5 flex items-center justify-center text-slate-400 hover:text-indigo-600 cursor-nwse-resize touch-none bg-white/80 dark:bg-slate-900/80 rounded-tl-md"
                                title="Tarik untuk ubah ukuran kartu"
                              >
                                <Maximize2 className="w-2.5 h-2.5" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const files = Array.from(e.dataTransfer.files || []).filter((f) =>
                      f.type.startsWith('image/')
                    );
                    if (files.length > 0 && currentLook) {
                      handleOpenDroppedPhotoModal(currentLook.id, files[0]);
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3"
                >
                  {sortLookItemsTopToBottom(currentLook.items).map((it) => {
                    const dk =
                      it.source === 'custom'
                        ? `custom::${it.productionCode || it.normalizedKey}`
                        : it.sku
                          ? `sku::${it.sku}`
                          : `cat::${it.normalizedKey}`;
                    const evalNeed = evaluatedByDedupKey.get(dk);

                    return (
                      <div
                        key={it.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-[3/4] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          {it.imageUrl ? (
                            <img src={it.imageUrl} alt={it.productName} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-slate-400">
                              <Package className="w-8 h-8 mb-1 opacity-60" />
                              <span className="text-[11px] font-semibold">{it.slot}</span>
                            </div>
                          )}
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-bold">
                            {it.slot}
                          </span>
                          <div className="absolute top-2 right-2 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleTriggerCardPhotoUpload(currentLook.id, it)}
                              disabled={uploadingCardItemId === it.id}
                              className="w-7 h-7 rounded-full bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow cursor-pointer"
                              title="Upload / Ganti Foto Sendiri (Google Drive)"
                            >
                              {uploadingCardItemId === it.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Camera className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateLookItem(currentLook.id, it)}
                              className="w-7 h-7 rounded-full bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow cursor-pointer"
                              title="Duplikat item"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveItemFromLook(currentLook.id, it.id)}
                              className="w-7 h-7 rounded-full bg-white/90 dark:bg-slate-900/90 text-rose-600 flex items-center justify-center shadow cursor-pointer"
                              title="Hapus dari Look"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                              {it.productName}
                            </div>

                            {/* Warna, Size, SKU Master badges */}
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {it.colorLabel && it.colorLabel !== 'Default' && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold">
                                  <Palette className="w-2.5 h-2.5" />
                                  {it.colorLabel}
                                </span>
                              )}
                              {it.preferredSize && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                                  <Ruler className="w-2.5 h-2.5" />
                                  {it.preferredSize}
                                </span>
                              )}
                              {it.sku && (
                                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                  {it.sku}
                                </span>
                              )}
                              {it.source === 'custom' && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 text-[10px] font-bold font-mono">
                                  <Tag className="w-2.5 h-2.5" />
                                  <span>{it.productionCode || 'NON-SKU'}</span>
                                </span>
                              )}
                            </div>

                            {/* Stock Status Pill */}
                            <div className="mt-1.5 space-y-1">
                              {evalNeed?.bucket === 'studio' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Ada di Studio ({evalNeed.studioQty})
                                </span>
                              ) : evalNeed?.bucket === 'borrow_wh' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300">
                                  <ShoppingBag className="w-3 h-3" />
                                  Pinjam Gudang ({evalNeed.whTotalQty})
                                </span>
                              ) : evalNeed?.bucket === 'take_store' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300">
                                  <Store className="w-3 h-3" />
                                  Ambil Store: {evalNeed.storeStocks[0]?.store}
                                </span>
                              ) : it.source === 'custom' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                  Barang Produksi / Non-SKU
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300">
                                  <AlertCircle className="w-3 h-3" />
                                  {it.sku ? 'Kosong di SKU ini' : 'Pilih Warna & Size'}
                                </span>
                              )}

                              {evalNeed?.otherSizeHint && (
                                <div className="text-[10px] text-amber-700 dark:text-amber-300 font-medium">
                                  {evalNeed.otherSizeHint}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center gap-1">
                              {it.source === 'catalog' && (
                                <button
                                  type="button"
                                  onClick={() => handleEditLookItemVariant(it)}
                                  className="flex-1 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <Palette className="w-3 h-3 text-indigo-600" />
                                  <span>{it.sku ? 'Ubah Warna / Size' : 'Pilih Warna & Size'}</span>
                                </button>
                              )}
                              {(currentSession?.looks.length || 0) > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCopySourceLookId(currentLook.id);
                                    setCopyToLookTargetItem(it);
                                  }}
                                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Salin ke Look lain"
                                >
                                  Salin Look
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              defaultValue={it.notes || ''}
                              onBlur={(e) => {
                                const nextVal = e.target.value.trim();
                                if (nextVal !== (it.notes || '')) {
                                  void handleUpdateLookItemField(currentLook.id, it.id, { notes: nextVal });
                                }
                              }}
                              placeholder="Catatan styling..."
                              className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        /* REKAP KEBUTUHAN VIEW */
        <div className="space-y-3">
          {/* Summary Strip + Actions */}
          <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300">
                Ada di Studio: {buckets.studio.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300">
                Perlu Pinjam Gudang: {buckets.borrowWh.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300">
                Perlu Ambil Store: {buckets.takeStore.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300">
                Produksi / Kosong: {buckets.customOrEmpty.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleRefreshStoreStocks}
                disabled={loadingStoreStock || loadingWhStock}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Store className={`w-3.5 h-3.5 ${loadingStoreStock ? 'animate-pulse' : ''}`} />
                <span>Cek Stok Store Terbaru</span>
              </button>
              {buckets.takeStore.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyStorePullList}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Daftar Store</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportStorePullCsv}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV Store</span>
                  </button>
                </>
              )}
              {canViewWarehouseStock && buckets.borrowWh.length > 0 && (
                <button
                  type="button"
                  onClick={handleBorrowWhAll}
                  className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Pinjam Semua dari Gudang ({buckets.borrowWh.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* 4 Bucket Lists */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* 1. Sudah di Studio */}
            <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-emerald-50/60 dark:bg-emerald-950/20 font-bold text-xs text-emerald-900 dark:text-emerald-200">
                1. Sudah Tersedia di Studio ({buckets.studio.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {buckets.studio.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-400">Belum ada produk yang tersedia di Studio.</div>
                ) : (
                  buckets.studio.map((n) => (
                    <div key={n.dedupKey} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {n.item.productName} {n.item.preferredSize ? `(${n.item.preferredSize})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {n.item.sku && <span className="font-mono mr-1.5">{n.item.sku}</span>}
                          <span>· {n.usedInLooks.join(', ')}</span>
                          {n.studioSizesSummary && <span className="font-mono ml-1.5">· {n.studioSizesSummary}</span>}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                        {n.studioQty} pcs
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 2. Perlu Pinjam Gudang */}
            <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-indigo-50/60 dark:bg-indigo-950/20 font-bold text-xs text-indigo-900 dark:text-indigo-200">
                2. Perlu Pinjam ke Gudang Utama ({buckets.borrowWh.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {buckets.borrowWh.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-400">Tidak ada produk yang perlu dipinjam dari Gudang.</div>
                ) : (
                  buckets.borrowWh.map((n) => (
                    <div key={n.dedupKey} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {n.item.productName} {n.item.preferredSize ? `(${n.item.preferredSize})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1">
                          {n.item.sku && <span className="font-mono">{n.item.sku} ·</span>}
                          <span>{n.usedInLooks.join(', ')}</span>
                          {n.usedInLooks.length > 1 && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold">
                              Dipakai di {n.usedInLooks.length} Look
                            </span>
                          )}
                          <span>· WH: <strong className="font-mono">{n.whTotalQty} pcs</strong></span>
                        </div>
                      </div>
                      {canViewWarehouseStock && (
                        <button
                          type="button"
                          onClick={() => handleBorrowWhSingle(n)}
                          className="h-8 px-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <ShoppingBag className="w-3 h-3" />
                          <span>Pinjam</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 3. Perlu Ambil dari Store */}
            <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900 dark:text-amber-200">
                  3. Perlu Ambil dari Store ({buckets.takeStore.length})
                </span>
                <span className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 font-mono">
                  Prioritas: {storePriorityOrder.join(' → ')}
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {buckets.takeStore.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-400">Tidak ada produk yang perlu ditarik dari Store.</div>
                ) : (
                  buckets.takeStore.map((n) => (
                    <div key={n.dedupKey} className="px-4 py-2.5 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {n.item.productName} {n.item.preferredSize ? `(${n.item.preferredSize})` : ''}
                        </span>
                        <span className="text-[11px] text-slate-500 shrink-0">{n.usedInLooks.join(', ')}</span>
                      </div>
                      {n.item.sku && (
                        <div className="text-[10.5px] font-mono text-slate-500">{n.item.sku}</div>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {n.storeStocks.slice(0, 5).map((s) => (
                          <span
                            key={s.store}
                            title={s.isPriority ? `${s.storeFullName} (Prioritas Store)` : s.storeFullName}
                            className={`px-2 py-0.5 rounded-md border text-[10.5px] font-mono font-bold ${
                              s.isPriority
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            }`}
                          >
                            {s.store}: {s.qty}{s.isPriority ? ' ★' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 4. Produk Baru (Non-SKU) & Kosong */}
            <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60 font-bold text-xs text-slate-800 dark:text-slate-100">
                4. Produk Baru (Non-SKU) &amp; Kosong ({buckets.customOrEmpty.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {buckets.customOrEmpty.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-400">Tidak ada produk baru atau stok kosong.</div>
                ) : (
                  buckets.customOrEmpty.map((n) => (
                    <div key={n.dedupKey} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {n.item.productName} {n.item.preferredSize ? `(${n.item.preferredSize})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {n.item.sku && <span className="font-mono mr-1.5">{n.item.sku}</span>}
                          <span>· {n.usedInLooks.join(', ')}</span>
                          {n.item.productionCode ? ` · Kode: ${n.item.productionCode}` : ''}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                          n.item.source === 'custom'
                            ? 'bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/50 dark:text-violet-300'
                            : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300'
                        }`}
                      >
                        {n.item.source === 'custom' ? 'Produksi / Non-SKU' : 'Kosong'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Color & Size Variant Picker Modal (Master Produk SKU + Optional Custom GDrive Photo) */}
      {pickerStyle && (() => {
        const activeColor = pickerStyle.colors[pickerColorIdx] || pickerStyle.colors[0];
        const activeVariant = activeColor?.sizes.find((sz) => sz.sku === pickerSku) || activeColor?.sizes[0];
        const previewImg =
          pickerCustomImageUrl ||
          (activeVariant ? katalogPhotoBySkuMap.get(activeVariant.sku)?.imageUrl : undefined) ||
          pickerStyle.imageUrl;

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
            <div className="w-full sm:max-w-lg bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    Pilih Warna &amp; Size (Master SKU)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {pickerStyle.baseStyle} · {pickerStyle.slot}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPickerStyle(null);
                    setEditingLookItemId(null);
                    setPickerCustomImageUrl('');
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmVariantPicker} className="p-5 space-y-4 overflow-y-auto">
                {/* Preview Reference Image + Upload Foto Sendiri (GDrive) */}
                <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  {previewImg ? (
                    <img
                      src={previewImg}
                      alt={pickerStyle.baseStyle}
                      className="w-16 h-20 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-lg bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                      <Package className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {activeColor?.productName || pickerStyle.baseStyle}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      SKU Terpilih: <strong className="text-indigo-600 dark:text-indigo-400">{activeVariant?.sku || '-'}</strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={pickerFileRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePickerCustomImageChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => pickerFileRef.current?.click()}
                        disabled={uploadingPickerImg}
                        className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {uploadingPickerImg ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3 text-indigo-600" />}
                        <span>{uploadingPickerImg ? 'Mengupload...' : 'Upload Foto Sendiri'}</span>
                      </button>
                      {pickerStyle.batchName && !pickerCustomImageUrl && (
                        <span className="text-[10px] text-slate-400">
                          Ref Katalog: {pickerStyle.batchName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 1. Pilih Warna */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-indigo-600" />
                    <span>1. Pilih Warna ({pickerStyle.colors.length})</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {pickerStyle.colors.map((col, idx) => {
                      const active = idx === pickerColorIdx;
                      const colStudioTotal = col.sizes.reduce((s, sz) => s + (studioStockBySkuMap.get(sz.sku) || 0), 0);
                      return (
                        <button
                          key={col.colorKey}
                          type="button"
                          onClick={() => {
                            setPickerColorIdx(idx);
                            const prefSize =
                              col.sizes.find((sz) => (studioStockBySkuMap.get(sz.sku) || 0) > 0) || col.sizes[0];
                            setPickerSku(prefSize?.sku || '');
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{col.colorLabel === 'Default' ? col.productName : col.colorLabel}</span>
                          {colStudioTotal > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-bold">
                              Studio {colStudioTotal}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Pilih Size (SKU Master) */}
                {activeColor && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase flex items-center gap-1.5">
                      <Ruler className="w-3.5 h-3.5 text-indigo-600" />
                      <span>2. Pilih Size &amp; SKU ({activeColor.sizes.length})</span>
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {activeColor.sizes.map((sz) => {
                        const active = sz.sku === activeVariant?.sku;
                        const stQty = studioStockBySkuMap.get(sz.sku) || 0;
                        const whInfo = canViewWarehouseStock
                          ? getExactSkuWhAvailability(sz.sku, activeColor.productName, sz.size)
                          : null;
                        const storeTotal = extractStoreStockFromProduct(sz.master, undefined, storePriorityOrder).reduce((s, r) => s + r.qty, 0);

                        return (
                          <button
                            key={sz.sku}
                            type="button"
                            onClick={() => setPickerSku(sz.sku)}
                            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-500 ring-1 ring-indigo-500/30'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                {sz.size}
                              </span>
                              {stQty > 0 ? (
                                <span className="text-[10px] font-bold text-emerald-600">Studio: {stQty}</span>
                              ) : whInfo ? (
                                <span className="text-[10px] font-bold text-indigo-600">WH: {whInfo.totalQty}</span>
                              ) : storeTotal > 0 ? (
                                <span className="text-[10px] font-bold text-amber-600">Store: {storeTotal}</span>
                              ) : (
                                <span className="text-[10px] text-slate-400">0</span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">{sz.sku}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Catatan Styling (Opsional)
                  </label>
                  <input
                    type="text"
                    value={pickerNotes}
                    onChange={(e) => setPickerNotes(e.target.value)}
                    placeholder="Contoh: Dipakai model A, padukan dengan belt hitam..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerStyle(null);
                      setEditingLookItemId(null);
                      setPickerCustomImageUrl('');
                    }}
                    className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {editingLookItemId ? 'Simpan Warna & Size' : `Masukkan ke ${currentLook?.title || 'Look'}`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Session Create / Rename Modal */}
      {sessionModalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {sessionModalMode === 'create' ? 'Buat Sesi Styling Baru' : 'Ubah Info Sesi Styling'}
              </h3>
              <button
                type="button"
                onClick={() => setSessionModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitSessionModal} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Sesi / Campaign Foto
                </label>
                <input
                  type="text"
                  required
                  value={sessionNameDraft}
                  onChange={(e) => setSessionNameDraft(e.target.value)}
                  placeholder="Contoh: Katalog Batch 331 A"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Pemotretan
                </label>
                <input
                  type="date"
                  value={sessionDateDraft}
                  onChange={(e) => setSessionDateDraft(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSessionModalMode(null)}
                  className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  Simpan Sesi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Pre-SKU Product Modal with Google Drive Upload */}
      {customModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
          <div className="w-full sm:max-w-lg bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ImagePlus className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Tambah Produk Baru (Kode Produksi / Non-SKU)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitCustomProduct} className="p-5 space-y-3.5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <div className="h-5 mb-1 flex items-center">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                      Nama Produk / Model *
                    </label>
                  </div>
                  <input
                    type="text"
                    required
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Contoh: Sample Blouse Lilac"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <div className="h-5 mb-1 flex items-center">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                      Kode Produksi
                    </label>
                  </div>
                  <input
                    type="text"
                    value={customProdCode}
                    onChange={(e) => setCustomProdCode(e.target.value)}
                    placeholder="Contoh: PROD-331-04"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <div className="h-5 mb-1 flex items-center">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                      Kategori Outfit
                    </label>
                  </div>
                  <select
                    value={customSlot}
                    onChange={(e) => setCustomSlot(e.target.value as StudioMixMatchSlot)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {STUDIO_MIXMATCH_SLOT_ORDER.map((sl) => (
                      <option key={sl} value={sl}>
                        {sl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="h-5 mb-1 flex items-center">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                      Size / Catatan Singkat
                    </label>
                  </div>
                  <input
                    type="text"
                    value={customSize}
                    onChange={(e) => setCustomSize(e.target.value)}
                    placeholder="Contoh: All Size / Sample M"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1324] text-xs font-medium text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Foto Produk (Upload Otomatis ke Google Drive)
                </label>
                <input
                  ref={customFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCustomImageFileChange}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50">
                  {customPreviewDataUrl || customGdriveUrl ? (
                    <img
                      src={customGdriveUrl || customPreviewDataUrl}
                      alt="Preview"
                      className="w-16 h-20 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-lg bg-slate-200/60 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                      <Camera className="w-5 h-5" />
                    </div>
                  )}
                  <div className="flex-1 min-w-[180px] space-y-1.5">
                    <button
                      type="button"
                      onClick={() => customFileRef.current?.click()}
                      disabled={uploadingCustomImg}
                      className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {uploadingCustomImg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                      <span>{uploadingCustomImg ? 'Mengupload ke Google Drive...' : 'Pilih / Foto Produk'}</span>
                    </button>
                    <p className="text-[10.5px] text-slate-500">
                      {customGdriveUrl
                        ? 'Foto tersimpan di Google Drive dan siap dipakai.'
                        : 'Foto dikompresi otomatis lalu diupload ke Google Drive (aman tanpa membebani database).'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploadingCustomImg}
                  className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  Masukkan ke {currentLook?.title || 'Look'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Salin Item ke Look Lain */}
      {copyToLookTargetItem && currentSession && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
          <div className="w-full sm:max-w-sm bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Salin ke Look Lain</h3>
              <button
                type="button"
                onClick={() => {
                  setCopyToLookTargetItem(null);
                  setCopySourceLookId(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Pilih tujuan Look untuk menyalin <strong>{copyToLookTargetItem.productName}</strong>
              {copyToLookTargetItem.preferredSize ? ` (${copyToLookTargetItem.preferredSize})` : ''}:
            </p>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {currentSession.looks
                .filter((l) => l.id !== (copySourceLookId || currentLook?.id))
                .map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => handleCopyItemToLook(copyToLookTargetItem, l.id)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-indigo-400 text-left text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between cursor-pointer"
                  >
                    <span>{l.title}</span>
                    <span className="text-[11px] font-normal text-slate-400">{l.items.length} item</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Pasangkan Foto Drag-Drop ke Master Produk atau Produk Baru */}
      {droppedPhotoState && currentSession && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
          <div className="w-full sm:max-w-xl bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Pasangkan Foto ke {currentSession.looks.find((l) => l.id === droppedPhotoState.targetLookId)?.title || 'Look'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Pilih produk dari Master SKU atau isi nama produk baru yang belum ada di Master.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDroppedPhotoState(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDroppedPhoto} className="p-5 space-y-4 overflow-y-auto">
              {/* Foto Preview + Upload Status */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <img
                  src={droppedPhotoState.gdriveUrl || droppedPhotoState.previewDataUrl}
                  alt="Preview Foto"
                  className="w-16 h-20 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {droppedPhotoState.uploading
                      ? 'Mengupload foto ke Google Drive...'
                      : droppedPhotoState.gdriveUrl
                        ? 'Foto siap & tersimpan di Google Drive'
                        : 'Upload foto gagal — coba ulang'}
                  </div>
                  <div className="inline-flex rounded-lg bg-white dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() =>
                        setDroppedPhotoState((prev) => (prev ? { ...prev, assignTab: 'master' } : null))
                      }
                      className={`h-7 px-2.5 rounded-md text-[11px] font-bold cursor-pointer ${
                        droppedPhotoState.assignTab === 'master'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Pilih Master SKU
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDroppedPhotoState((prev) => (prev ? { ...prev, assignTab: 'custom' } : null))
                      }
                      className={`h-7 px-2.5 rounded-md text-[11px] font-bold cursor-pointer ${
                        droppedPhotoState.assignTab === 'custom'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Produk Baru Custom
                    </button>
                  </div>
                </div>
              </div>

              {droppedPhotoState.assignTab === 'master' ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={droppedPhotoState.masterSearch}
                      onChange={(e) =>
                        setDroppedPhotoState((prev) =>
                          prev ? { ...prev, masterSearch: e.target.value } : null
                        )
                      }
                      placeholder="Ketik nama produk atau SKU Master..."
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-xl p-1.5">
                    {filteredDroppedModalStyles.map((st) => {
                      const active = droppedPhotoState.selectedStyle?.styleKey === st.styleKey;
                      return (
                        <button
                          key={st.styleKey}
                          type="button"
                          onClick={() => {
                            const firstColor = st.colors[0];
                            const firstSize = firstColor?.sizes[0];
                            setDroppedPhotoState((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    selectedStyle: st,
                                    selectedColorIdx: 0,
                                    selectedSku: firstSize?.sku || '',
                                  }
                                : null
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span className="truncate">{st.baseStyle}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">{st.slot}</span>
                        </button>
                      );
                    })}
                    {filteredDroppedModalStyles.length === 0 && (
                      <div className="py-4 text-center text-[11px] text-slate-400">
                        Produk tidak ditemukan. Gunakan tab Produk Baru Custom untuk barang baru.
                      </div>
                    )}
                  </div>

                  {droppedPhotoState.selectedStyle && (() => {
                    const colors = droppedPhotoState.selectedStyle.colors;
                    const activeColor = colors[droppedPhotoState.selectedColorIdx] || colors[0];
                    const sizes = activeColor?.sizes || [];
                    return (
                      <div className="space-y-2.5">
                        <div>
                          <div className="text-[10.5px] font-bold text-slate-500 uppercase mb-1">Warna</div>
                          <div className="flex flex-wrap gap-1.5">
                            {colors.map((c, idx) => (
                              <button
                                key={c.colorKey}
                                type="button"
                                onClick={() =>
                                  setDroppedPhotoState((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          selectedColorIdx: idx,
                                          selectedSku: c.sizes[0]?.sku || '',
                                        }
                                      : null
                                  )
                                }
                                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                                  idx === droppedPhotoState.selectedColorIdx
                                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {c.colorLabel}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="text-[10.5px] font-bold text-slate-500 uppercase mb-1">Size &amp; SKU</div>
                          <div className="flex flex-wrap gap-1.5">
                            {sizes.map((sz) => (
                              <button
                                key={sz.sku}
                                type="button"
                                onClick={() =>
                                  setDroppedPhotoState((prev) =>
                                    prev ? { ...prev, selectedSku: sz.sku } : null
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer text-left ${
                                  droppedPhotoState.selectedSku === sz.sku
                                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 font-bold'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                <span>{sz.size}</span>
                                <span className="ml-1.5 font-mono text-[10px] text-slate-400">{sz.sku}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1 block">
                        Kode Produksi
                      </label>
                      <input
                        type="text"
                        value={droppedPhotoState.customProdCode}
                        onChange={(e) =>
                          setDroppedPhotoState((prev) =>
                            prev ? { ...prev, customProdCode: e.target.value } : null
                          )
                        }
                        placeholder="Mis: PRD-2612-01"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1 block">
                        Plot Posisi
                      </label>
                      <select
                        value={droppedPhotoState.customSlot}
                        onChange={(e) =>
                          setDroppedPhotoState((prev) =>
                            prev ? { ...prev, customSlot: e.target.value as StudioMixMatchSlot } : null
                          )
                        }
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                      >
                        {STUDIO_MIXMATCH_SLOT_ORDER.map((sl) => (
                          <option key={sl} value={sl}>
                            {sl}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1 block">
                        Nama Produk Baru *
                      </label>
                      <input
                        type="text"
                        value={droppedPhotoState.customName}
                        onChange={(e) =>
                          setDroppedPhotoState((prev) =>
                            prev ? { ...prev, customName: e.target.value } : null
                          )
                        }
                        placeholder="Mis: Aurelia Knit Top"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1 block">
                        Size (Opsional)
                      </label>
                      <input
                        type="text"
                        value={droppedPhotoState.customSize}
                        onChange={(e) =>
                          setDroppedPhotoState((prev) =>
                            prev ? { ...prev, customSize: e.target.value } : null
                          )
                        }
                        placeholder="Mis: All Size / M"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1 block">
                  Catatan Styling (Opsional)
                </label>
                <input
                  type="text"
                  value={droppedPhotoState.customNotes}
                  onChange={(e) =>
                    setDroppedPhotoState((prev) =>
                      prev ? { ...prev, customNotes: e.target.value } : null
                    )
                  }
                  placeholder="Contoh: Dipadukan dengan rok hitam..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDroppedPhotoState(null)}
                  className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={droppedPhotoState.uploading}
                  className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  Simpan ke Look
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pengingat Jumlah Pinjam untuk SKU Dipakai di Beberapa Look */}
      {borrowReminderModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
          <div className="w-full sm:max-w-lg bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {borrowReminderModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBorrowReminderModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Ada produk yang dipakai di lebih dari satu Look. Pilih jumlah yang ingin dipinjam: cukup <strong>1 pcs</strong> jika dipakai bergantian, atau sesuai jumlah Look jika butuh terpisah.
              </p>

              <div className="space-y-2.5">
                {borrowReminderModal.items
                  .filter((it) => it.lookCount > 1)
                  .map((it) => (
                    <div
                      key={it.sku}
                      className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {it.nama_produk} ({it.size})
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="font-mono">{it.sku}</span>
                            <span>· Dipakai di: <strong>{it.lookTitles.join(', ')}</strong></span>
                            <span>· Stok WH: <strong className="font-mono">{it.whStock}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() =>
                              setBorrowReminderModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((row) =>
                                        row.sku === it.sku ? { ...row, qty: 1 } : row
                                      ),
                                    }
                                  : null
                              )
                            }
                            className={`h-7 px-2.5 rounded-md text-[11px] font-bold cursor-pointer ${
                              it.qty === 1
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            1 pcs · Bergantian
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setBorrowReminderModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((row) =>
                                        row.sku === it.sku
                                          ? { ...row, qty: Math.min(it.whStock || it.lookCount, it.lookCount) }
                                          : row
                                      ),
                                    }
                                  : null
                              )
                            }
                            className={`h-7 px-2.5 rounded-md text-[11px] font-bold cursor-pointer ${
                              it.qty === Math.min(it.whStock || it.lookCount, it.lookCount)
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {Math.min(it.whStock || it.lookCount, it.lookCount)} pcs · Per Look
                          </button>
                        </div>

                        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() =>
                              setBorrowReminderModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((row) =>
                                        row.sku === it.sku
                                          ? { ...row, qty: Math.max(1, row.qty - 1) }
                                          : row
                                      ),
                                    }
                                  : null
                              )
                            }
                            className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center text-xs font-mono font-bold text-slate-900 dark:text-white">
                            {it.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setBorrowReminderModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((row) =>
                                        row.sku === it.sku
                                          ? { ...row, qty: Math.min(it.whStock || 99, row.qty + 1) }
                                          : row
                                      ),
                                    }
                                  : null
                              )
                            }
                            className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>

              {borrowReminderModal.items.some((it) => it.lookCount === 1) && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
                  + {borrowReminderModal.items.filter((it) => it.lookCount === 1).length} produk lainnya otomatis dipinjam 1 pcs.
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBorrowReminderModal(null)}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const payload = borrowReminderModal.items.map(({ sku, nama_produk, size, lokasi, qty }) => ({
                    sku,
                    nama_produk,
                    size,
                    lokasi,
                    qty,
                  }));
                  setBorrowReminderModal(null);
                  submitBorrowPayloadToCart(payload);
                }}
                className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Masukkan ke Cart</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
