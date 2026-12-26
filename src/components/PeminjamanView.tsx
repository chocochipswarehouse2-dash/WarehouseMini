import { getLocalUsers } from '../utils/localStore';
import { getSavedModuleSubTab, saveModuleSubTab } from '../utils/workspaceState';
import { NumberInput } from './common/NumberInput';
import { MobileExpandingTabs } from './common/MobileExpandingTabs';
import React, { useState, useEffect, useMemo, useDeferredValue, useRef } from 'react';
import { showGlobalLoading, hideGlobalLoading } from '../utils/globalLoading';
import {
  FileText, Info,
  Plus,
  Trash2,
  Send,
  RefreshCw,
  Download,
  Share2,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Clock,
  User,
  Calendar,
  Layers,
  Search,
  Check,
  Copy,
  ChevronDown,
  X,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Building,
  Smartphone,
  Phone,
  ExternalLink,
  MessageSquare,
  Loader2,
  MapPin,
  Edit2,
  Table,
  LayoutGrid,
  RotateCcw,
  CalendarCheck,
  CalendarClock,
  ArrowUpDown,
  Eye,
  ShoppingBag,
  Tv,
} from 'lucide-react';
import { PhysicalScanInput } from './PhysicalScanInput';
import { LiveDisplayTab, DisplayBorrowCartItem } from './peminjaman/LiveDisplayTab';
import { StudioMixMatchTab } from './peminjaman/StudioMixMatchTab';
import {
  sendPeminjamanAutoWhatsApp,
  sendFonnteMessage,
  generatePeminjamanGroupMessage,
  generatePeminjamanPersonalMessage,
  getWhatsAppWebUrl,
  getFonnteConfig,
  normalizeWhatsAppNumber,
} from '../services/whatsapp';
import { ProductItem, PeminjamanItemForm, PeminjamanRecord, ChannelStockItem, UserSession, PickingListItem, StockRealtimeItem } from '../types';
import { showPushNotification } from '../services/pushNotification';
import QRCode from 'qrcode';
import {
  fetchPeminjamanFromSupabase,
  savePeminjamanToSupabase,
  updatePeminjamanInSupabase,
  deletePeminjamanFromSupabase,
  returnPeminjamanSupabase,
  getSupabaseClient,
  fetchRealtimeChannelStocksSupabase,
  fetchChannelStocksBySkus,
  fetchStockForSkus,
  isWarehouseLocation,
  supabaseFetch,
  insertPickingListRowsToSupabase,
  ensurePickingInvoiceForSjSupabase,
  isDummyProduct,
  syncSmartLowEgressCache,
  searchActiveProductsLive,
} from '../services/supabase';
import { globalRealtimeStore } from '../services/store';
import {
  getLocalPeminjamanRecords,
  saveLocalPeminjamanRecords,
  FALLBACK_CHANNEL_STOCKS,
} from '../utils/localStore';
import { savePendingOfflinePeminjaman, getAllProductsFromLocalDb } from '../services/localDb';
import {
  rankProductPartialMatches,
  extractSizeFromSku,
  formatProductNameWithSize,
  cleanProductName,
  resolveProductName,
  resolveProductDisplaySize,
} from '../utils/sortUtils';
import { isCorruptedSku } from '../utils/anomalyUtils';
import { lookupProductBySku } from '../utils/productLookup';
import {
  isSuperadmin,
  hasPermission,
  canAccessDisplayLiveTab,
  canAccessStudioMixMatchTab,
} from '../services/permissions';
import { sortLocationsByChannelStrategy } from '../utils/pickingAllocationEngine';

interface ProductLocationInfo {
  lokasi: string;
  qty?: number;
  isPrimary?: boolean;
  source?: 'REALTIME_STOCK' | 'CATALOG' | 'SJ';
  area?: string;
}

interface PeminjamanViewProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onRefreshCatalog: () => void;
}

export const PeminjamanView: React.FC<PeminjamanViewProps> = React.memo(({
  session,
  productCatalog,
  onShowToast,
  onRefreshCatalog,
}) => {
  // Permission checks
  const userIsAdmin = isSuperadmin(session);
  const canEditData = userIsAdmin || hasPermission(session, 'action_edit_master');
  const canDeleteData = userIsAdmin || hasPermission(session, 'action_delete_master');
  const canExportData = userIsAdmin || hasPermission(session, 'action_export_data');
  // Lokasi & jumlah stok gudang hanya dibutuhkan di sisi Admin & Picker (Picking List), tidak ditampilkan ke peminta (chocolive / chocostyling / dll)
  const canViewWarehousePickingInfo = userIsAdmin || hasPermission(session, 'menu_ops_picking');
  const canAccessDisplayLive = canAccessDisplayLiveTab(session);
  const canAccessStudioMixMatch = canAccessStudioMixMatchTab(session);

  // Navigation tabs for mobile / view switcher (dipulihkan otomatis saat reload/update)
  const [activeTab, setActiveTab] = useState<'form' | 'stok' | 'display_live' | 'studio_mixmatch' | 'riwayat'>(() => {
    const allowed: Array<'form' | 'stok' | 'display_live' | 'studio_mixmatch' | 'riwayat'> = ['form', 'stok', 'riwayat'];
    if (canAccessDisplayLive) allowed.push('display_live');
    if (canAccessStudioMixMatch) allowed.push('studio_mixmatch');
    return getSavedModuleSubTab('peminjaman', allowed, session?.username) || 'form';
  });
  const [hasVisitedDisplayLive, setHasVisitedDisplayLive] = useState<boolean>(false);
  const [hasVisitedStudioMixMatch, setHasVisitedStudioMixMatch] = useState<boolean>(false);
  const [displayLimit, setDisplayLimit] = useState(30);

  useEffect(() => {
    if (activeTab === 'studio_mixmatch' && !canAccessStudioMixMatch) {
      setActiveTab('form');
      return;
    }
    if (activeTab === 'display_live' && !canAccessDisplayLive) {
      setActiveTab('form');
      return;
    }
    saveModuleSubTab('peminjaman', activeTab, session?.username);
    if (activeTab === 'display_live' && !hasVisitedDisplayLive) {
      setHasVisitedDisplayLive(true);
    }
    if (activeTab === 'studio_mixmatch' && !hasVisitedStudioMixMatch) {
      setHasVisitedStudioMixMatch(true);
    }
  }, [
    activeTab,
    canAccessDisplayLive,
    canAccessStudioMixMatch,
    hasVisitedDisplayLive,
    hasVisitedStudioMixMatch,
    session?.username,
  ]);

  // Recovery of in-progress Peminjaman form draft (prevents data loss on reload or force close)
  const initialFormDraft = useMemo(() => {
    try {
      const raw = localStorage.getItem('wms_peminjaman_active_draft');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.namaPeminjam || parsed.keperluan || (Array.isArray(parsed.items) && parsed.items.some((it: any) => it.produk || it.sku)))) {
          return parsed;
        }
      }
    } catch {}
    return null;
  }, []);

  // Form State
  const [namaPeminjam, setNamaPeminjam] = useState<string>(() => initialFormDraft?.namaPeminjam || '');
  const [noWaPeminjam, setNoWaPeminjam] = useState<string>(() => initialFormDraft?.noWaPeminjam || '');
  const [keperluan, setKeperluan] = useState<string>(() => initialFormDraft?.keperluan || '');
  const [tglPinjam, setTglPinjam] = useState<string>(() => initialFormDraft?.tglPinjam || new Date().toISOString().slice(0, 10));
  const [estimasiKembali, setEstimasiKembali] = useState<string>(() => initialFormDraft?.estimasiKembali || '');
  const [autoSendWa, setAutoSendWa] = useState<boolean>(() => getFonnteConfig().autoSendEnabled);
  const [items, setItems] = useState<PeminjamanItemForm[]>(() => {
    if (initialFormDraft?.items && Array.isArray(initialFormDraft.items) && initialFormDraft.items.length > 0) {
      return initialFormDraft.items.filter((it: any) => it && (String(it.sku || '').trim() || String(it.produk || '').trim()));
    }
    return [];
  });
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [pendingBorrowImport, setPendingBorrowImport] = useState<{
    displayItems: DisplayBorrowCartItem[];
    targetStudioLabel: string;
    formattedKeperluan: string;
  } | null>(null);

  // Auto-Save active Peminjaman draft
  useEffect(() => {
    const hasData = Boolean(namaPeminjam.trim() || keperluan.trim() || items.some(it => String(it.produk || '').trim() || String(it.sku || '').trim()));
    if (hasData) {
      const timer = setTimeout(() => {
        try {
          localStorage.setItem('wms_peminjaman_active_draft', JSON.stringify({
            namaPeminjam,
            noWaPeminjam,
            keperluan,
            tglPinjam,
            estimasiKembali,
            items,
            updatedAt: Date.now(),
          }));
        } catch {}
      }, 300);
      return () => clearTimeout(timer);
    } else {
      try {
        localStorage.removeItem('wms_peminjaman_active_draft');
      } catch {}
    }
  }, [namaPeminjam, noWaPeminjam, keperluan, tglPinjam, estimasiKembali, items]);

  // BeforeUnload guard to prevent accidental tab closing or reload
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasContent = Boolean(namaPeminjam.trim() || keperluan.trim() || items.some(it => it.produk.trim() || it.sku.trim()));
      if (hasContent) {
        e.preventDefault();
        e.returnValue = 'Data formulir peminjaman sedang diisi. Data tersimpan di draft lokal, yakin ingin me-reload?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [namaPeminjam, keperluan, items]);

  // Local users list for auto-complete/suggestions
  const localUsers = useMemo(() => getLocalUsers(), []);

  // Handle borrower name input change with auto-fill phone if available
  const handleNamaPeminjamChange = (val: string) => {
    setNamaPeminjam(val);
    if (!noWaPeminjam.trim()) {
      const match = localUsers.find(
        (u) => (u.name && u.name.toLowerCase() === val.toLowerCase()) ||
               (u.username && u.username.toLowerCase() === val.toLowerCase())
      );
      if (match?.phone) {
        setNoWaPeminjam(match.phone);
      }
    }
  };

  // Channel stock state - Loaded directly from Supabase realtime
  const [selectedChannel, setSelectedChannel] = useState<'STUDIO' | 'SHOPEE' | 'TIKTOK' | 'IGLIVE' | 'ALL'>('STUDIO');
  const [searchStock, setSearchStock] = useState<string>('');
  const [searchHistory, setSearchHistory] = useState<string>('');
  const [channelStocks, setChannelStocks] = useState<ChannelStockItem[]>([]);
  const [loadingStock, setLoadingStock] = useState<boolean>(false);
  const hasInitialLoadedRef = useRef<boolean>(false);
  const [realtimeSkuStocks, setRealtimeSkuStocks] = useState<Record<string, StockRealtimeItem[]>>({});
  const [, setRackConfigVersion] = useState<number>(0);

  useEffect(() => {
    const handleConfigUpdate = () => setRackConfigVersion((v) => v + 1);
    window.addEventListener('wms_rack_capacity_config_updated', handleConfigUpdate);
    return () => {
      window.removeEventListener('wms_rack_capacity_config_updated', handleConfigUpdate);
    };
  }, []);

  // Master Product Catalog with offline IndexedDB fallback and on-the-fly live lookup cache
  const [offlineCatalog, setOfflineCatalog] = useState<ProductItem[]>([]);
  const [extraCatalogItems, setExtraCatalogItems] = useState<ProductItem[]>([]);

  // Ensure full offline catalog from local IndexedDB if productCatalog prop is initially empty or updating
  useEffect(() => {
    let isSubscribed = true;
    if (!productCatalog || productCatalog.length === 0) {
      getAllProductsFromLocalDb().then((prods) => {
        if (isSubscribed && prods && prods.length > 0) {
          setOfflineCatalog(prods.filter((p) => !isDummyProduct(p)));
        } else {
          // If IndexedDB is empty, run smart delta cache sync then read from IndexedDB
          syncSmartLowEgressCache()
            .then(() => getAllProductsFromLocalDb())
            .then((supaProds) => {
              if (isSubscribed && supaProds && supaProds.length > 0) {
                setOfflineCatalog(supaProds.filter((p) => !isDummyProduct(p)));
              }
            })
            .catch(() => {});
        }
      });
    }
    return () => {
      isSubscribed = false;
    };
  }, [productCatalog]);

  // Combined Master Catalog: Prop Catalog + Offline IndexedDB + Extra Live-fetched Items
  const combinedMasterCatalog = useMemo(() => {
    const map = new Map<string, ProductItem>();

    // 1. Offline fallback if prop is empty
    if (offlineCatalog.length > 0) {
      offlineCatalog.forEach((p) => {
        if (!p) return;
        const k = String(p.k || (p as any).sku || '').trim().toUpperCase();
        if (k && !isDummyProduct(p)) map.set(k, p);
      });
    }

    // 2. Authoritative productCatalog prop
    (productCatalog || []).forEach((p) => {
      if (!p) return;
      const k = String(p.k || (p as any).sku || '').trim().toUpperCase();
      if (k && !isDummyProduct(p)) map.set(k, p);
    });

    // 3. Extra live-fetched items from Supabase
    extraCatalogItems.forEach((p) => {
      if (!p) return;
      const k = String(p.k || (p as any).sku || '').trim().toUpperCase();
      if (k && !isDummyProduct(p) && !map.has(k)) map.set(k, p);
    });

    return Array.from(map.values());
  }, [productCatalog, offlineCatalog, extraCatalogItems]);

  // Fast O(1) lookup dictionary for product catalog
  const catalogLookupMap = useMemo(() => {
    const map = new Map<string, ProductItem>();
    combinedMasterCatalog.forEach((p) => {
      const k = String(p.k || (p as any).sku || '').trim().toUpperCase();
      if (k) map.set(k, p);
    });
    return map;
  }, [combinedMasterCatalog]);

  // Fast O(1) lookup dictionary for channel stocks
  const channelStockSkuMap = useMemo(() => {
    const map = new Map<string, ChannelStockItem>();
    channelStocks.forEach((cs) => {
      const k = (cs.sku || '').toUpperCase().trim();
      if (k) map.set(k, cs);
    });
    return map;
  }, [channelStocks]);

  // Helper to extract warehouse locations with stock > 0
  const getProductLocations = (sku: string, itemLokasi?: string): ProductLocationInfo[] => {
    const cleanSku = String(sku || '').trim().toUpperCase();
    if (!cleanSku) return [];
    const map = new Map<string, ProductLocationInfo>();

    // 1. Authoritative check: live Supabase stok_real_fisik data
    const isRealtimeChecked = cleanSku in realtimeSkuStocks;
    if (isRealtimeChecked) {
      const realtimeList = realtimeSkuStocks[cleanSku] || [];
      // ONLY recommend warehouse locations that currently have physical stock (sisa_stok > 0)!
      realtimeList.forEach((stk) => {
        const loc = String(stk.lokasi || '').trim().toUpperCase();
        const qty = Number(stk.sisa_stok) || 0;
        if (loc && loc !== '-' && loc !== '--' && isWarehouseLocation(loc, stk.area) && qty > 0) {
          const existing = map.get(loc);
          if (existing) {
            existing.qty = (existing.qty || 0) + qty;
          } else {
            map.set(loc, {
              lokasi: loc,
              qty: qty,
              isPrimary: false,
              source: 'REALTIME_STOCK',
              area: stk.area || 'Warehouse',
            });
          }
        }
      });

      const sorted = sortLocationsByChannelStrategy(
        Array.from(map.values()).map((v) => ({ lokasi: v.lokasi, qty: Math.max(1, v.qty || 0), area: v.area })),
        'peminjaman'
      ).primaryLocs
        .map((r) => map.get(r.lokasi)!)
        .filter(Boolean);
      if (sorted.length > 0) {
        sorted[0].isPrimary = true;
      }
      return sorted;
    }

    // 2. Fallback only while realtime data is still loading
    const strItemLokasi = String(itemLokasi || '').trim();
    if (strItemLokasi && strItemLokasi !== '-' && strItemLokasi !== '--' && !strItemLokasi.toUpperCase().includes('BLOK F')) {
      const parts = strItemLokasi
        .split(/[,/;\n|]+/)
        .map((s) => String(s || '').trim().toUpperCase())
        .filter((loc) => loc && loc !== '-' && loc !== '--' && isWarehouseLocation(loc));
      parts.forEach((loc) => {
        map.set(loc, {
          lokasi: loc,
          isPrimary: map.size === 0,
          source: 'SJ',
        });
      });
    }

    const catMatch = catalogLookupMap.get(cleanSku);
    if (catMatch && Array.isArray(catMatch.locList)) {
      catMatch.locList.forEach((itemLoc) => {
        if (typeof itemLoc === 'object' && itemLoc && itemLoc.lokasi) {
          const loc = String(itemLoc.lokasi || '').trim().toUpperCase();
          const qty = Number(itemLoc.qty) || 0;
          if (loc && loc !== '-' && loc !== '--' && isWarehouseLocation(loc) && qty > 0) {
            if (!map.has(loc)) {
              map.set(loc, {
                lokasi: loc,
                qty: qty,
                isPrimary: map.size === 0,
                source: 'CATALOG',
              });
            }
          }
        }
      });
    }

    const rawAllLocs = Array.from(map.values()).filter((l) => l && l.lokasi && l.lokasi !== '-' && isWarehouseLocation(l.lokasi));
    const byLok = new Map(rawAllLocs.map((v) => [v.lokasi, v]));
    const allLocs = sortLocationsByChannelStrategy(
      rawAllLocs.map((v) => ({ lokasi: v.lokasi, qty: Math.max(1, v.qty || 0), area: v.area })),
      'peminjaman'
    ).primaryLocs
      .map((r) => byLok.get(r.lokasi)!)
      .filter(Boolean);
    return allLocs;
  };

  // Helper to get recorded rack locations that have 0 stock
  const getRecordedEmptyLocations = (sku: string): string[] => {
    const cleanSku = String(sku || '').trim().toUpperCase();
    if (!cleanSku || !(cleanSku in realtimeSkuStocks)) return [];
    const list = realtimeSkuStocks[cleanSku] || [];
    const emptyLocs: string[] = [];
    list.forEach((stk) => {
      const loc = String(stk.lokasi || '').trim().toUpperCase();
      const qty = Number(stk.sisa_stok) || 0;
      if (loc && loc !== '-' && loc !== '--' && isWarehouseLocation(loc, stk.area) && qty <= 0) {
        if (!emptyLocs.includes(loc)) emptyLocs.push(loc);
      }
    });
    return emptyLocs;
  };

  // Automatically fetch realtime warehouse stocks for all SKUs in the loan form
  const formSkusKey = useMemo(() => {
    return items
      .map((it) => (it.sku || '').trim().toUpperCase())
      .filter(Boolean)
      .sort()
      .join(',');
  }, [items]);

  useEffect(() => {
    if (!canViewWarehousePickingInfo) return;
    const skus = items.map((it) => (it.sku || '').trim().toUpperCase()).filter(Boolean);
    const uniqueSkus = Array.from(new Set(skus)).filter((s) => !(s in realtimeSkuStocks));
    if (!uniqueSkus.length) return;

    fetchStockForSkus(uniqueSkus, { emitStockDelta: false })
      .then((stocks) => {
        const map: Record<string, StockRealtimeItem[]> = {};
        uniqueSkus.forEach((s) => { map[s] = []; });
        stocks.forEach((stk) => {
          const key = (stk.sku || '').toUpperCase().trim();
          if (!map[key]) map[key] = [];
          map[key].push(stk);
        });
        setRealtimeSkuStocks((prev) => ({ ...prev, ...map }));
      })
      .catch((err) => console.warn('Gagal memuat stok lokasi realtime peminjaman:', err));
  }, [formSkusKey, canViewWarehousePickingInfo]);
  
  const isFetchingChannelStocksRef = useRef<boolean>(false);

  // Load real channel stocks from Supabase
  const loadChannelStocks = async (showToast = false, keyword?: string) => {
    if (isFetchingChannelStocksRef.current && !keyword && !showToast) return;
    isFetchingChannelStocksRef.current = true;
    setLoadingStock(true);
    try {
      const liveStocks = await fetchRealtimeChannelStocksSupabase(keyword, showToast);
      hasInitialLoadedRef.current = true;
      if (liveStocks && liveStocks.length > 0) {
        setChannelStocks((prev) => {
          const map = new Map<string, ChannelStockItem>();
          if (keyword) {
            prev.forEach((it) => map.set(it.sku.toUpperCase(), it));
          }
          liveStocks.forEach((it) => map.set(it.sku.toUpperCase(), it));
          return Array.from(map.values()).sort((a, b) => {
            if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
            const pA = a.produk.toLowerCase();
            const pB = b.produk.toLowerCase();
            return pA < pB ? -1 : pA > pB ? 1 : 0;
          });
        });
        if (showToast) onShowToast(`Berhasil memuat ${liveStocks.length} data stok real-time dari Database!`, 'success');
      } else {
        if (!keyword) {
          setChannelStocks([]);
        }
        if (showToast) onShowToast('Stok real-time diperbarui (tidak ada stok di channel ini)', 'info');
      }
    } catch (err) {
      console.warn('Error loading real stock from Supabase:', err);
      if (showToast) onShowToast('Gagal memuat stok real Database', 'error');
    } finally {
      hasInitialLoadedRef.current = true;
      isFetchingChannelStocksRef.current = false;
      setLoadingStock(false);
    }
  };

  // Full Refresh method matching GAS loadPeminjamanInitData
  const handleFullRefresh = async () => {
    setLoadingStock(true);
    try {
      onRefreshCatalog();
      await loadChannelStocks(true);
      const data = await fetchPeminjamanFromSupabase(100);
      if (data && data.length > 0) {
        setRecords(data);
      }
      onShowToast('Data SPS & Stok Peminjaman berhasil diperbarui!', 'success');
    } catch (e) {
      console.warn('Refresh error:', e);
      onShowToast('Gagal menyinkronkan data', 'error');
    } finally {
      setLoadingStock(false);
    }
  };

  // Live search debounce effect for realtime stock lookup (0 byte egress when channelStocks already loaded)
  useEffect(() => {
    if (channelStocks.length > 0) return;
    if (!searchStock.trim() || searchStock.trim().length < 2) return;
    const timer = setTimeout(() => {
      loadChannelStocks(false, searchStock.trim());
    }, 400);
    return () => clearTimeout(timer);
  }, [searchStock, channelStocks.length]);

  // Loan Records history from Supabase with instant local cache
  const [records, setRecords] = useState<PeminjamanRecord[]>(() => {
    try {
      const cached = localStorage.getItem('wms_peminjaman_cache');
      if (cached) return JSON.parse(cached);
    } catch {}
    return getLocalPeminjamanRecords();
  });

  // Modal State for Surat Jalan (PDF / Print / WhatsApp)
  const [selectedRecordForModal, setSelectedRecordForModal] = useState<PeminjamanRecord | null>(null);
  const [copiedWaType, setCopiedWaType] = useState<'personal' | 'grup' | null>(null);
  const [isSendingWaType, setIsSendingWaType] = useState<'personal' | 'grup' | null>(null);
  const [modalWaPeminjam, setModalWaPeminjam] = useState<string>('');

  useEffect(() => {
    if (selectedRecordForModal) {
      setModalWaPeminjam(selectedRecordForModal.noWaPeminjam || selectedRecordForModal.no_wa_peminjam || '');
      // Selalu tarik data stok lokasi terbaru (anti-stale cache) saat modal detail dibuka oleh Admin/Picker
      if (canViewWarehousePickingInfo && Array.isArray(selectedRecordForModal.items)) {
        const modalSkus = Array.from(
          new Set(selectedRecordForModal.items.map((it) => String(it.sku || '').trim().toUpperCase()).filter(Boolean))
        );
        if (modalSkus.length > 0) {
          fetchStockForSkus(modalSkus)
            .then((stocks) => {
              const map: Record<string, StockRealtimeItem[]> = {};
              modalSkus.forEach((s) => {
                map[s] = [];
              });
              stocks.forEach((stk) => {
                const key = (stk.sku || '').toUpperCase().trim();
                if (!map[key]) map[key] = [];
                map[key].push(stk);
              });
              setRealtimeSkuStocks((prev) => ({ ...prev, ...map }));
            })
            .catch(() => {});
        }
      }
    }
  }, [selectedRecordForModal, canViewWarehousePickingInfo]);

  // Edit & Delete Modal States
  const [editingRecord, setEditingRecord] = useState<PeminjamanRecord | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [deleteConfirmRecord, setDeleteConfirmRecord] = useState<PeminjamanRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [editProductSearch, setEditProductSearch] = useState<string>('');
  const [showEditProductDropdown, setShowEditProductDropdown] = useState<boolean>(false);

  const editCatalogSuggestions = useMemo(() => {
    const q = editProductSearch.trim();
    if (!q || q.length < 2) return [];
    return rankProductPartialMatches(
      q,
      combinedMasterCatalog,
      (prod: any) => ({
        sku: String(prod?.sku || prod?.k || ''),
        name: String(prod?.nama_produk || prod?.nama || prod?.p || ''),
        size: String(prod?.size || prod?.s || ''),
        color: String(prod?.warna || prod?.color || ''),
        category: String(prod?.category || prod?.kategori || ''),
        location: String(prod?.lokasi || ''),
      }),
      10
    );
  }, [combinedMasterCatalog, editProductSearch]);

  // Load SPS records and real-time stocks from Supabase on mount & set up realtime listener
  useEffect(() => {
    let isMounted = true;
    
    // Initial fetch (100 recent records)
    fetchPeminjamanFromSupabase(100).then((d) => {
      if (isMounted && d && d.length > 0) setRecords(d);
    });
    loadChannelStocks();

    // Supabase Realtime via global store (skip hidden tabs + debounce + channel-zone filter)
    let debounceTimer: any = null;
    let peminjamanTimer: any = null;
    const pendingSkus = new Set<string>();

    const isChannelZonePayload = (row: any): boolean => {
      if (!row || typeof row !== 'object') return false;
      const lok = String(row.lokasi || '').trim().toUpperCase();
      const area = String(row.area || '').trim().toUpperCase();
      const combined = `${lok} ${area}`;
      return /SHOPEE|TIKTOK|TTK|IGLIVE|IG LIVE|STUDIO|BLOK F|SAMPLE|FOTO/.test(combined);
    };

    const handlePeminjamanChange = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (peminjamanTimer) clearTimeout(peminjamanTimer);
      peminjamanTimer = setTimeout(() => {
        if (!isMounted || (typeof document !== 'undefined' && document.hidden)) return;
        fetchPeminjamanFromSupabase(100).then((d) => {
          if (isMounted && d && d.length > 0) setRecords(d);
        });
      }, 1500);
    };

    const updateDeltaStocks = async () => {
      if (pendingSkus.size === 0 || !isMounted) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const skus = Array.from(pendingSkus);
      pendingSkus.clear();
      
      try {
        const deltaRows = await fetchChannelStocksBySkus(skus);
        if (deltaRows.length > 0) {
          setChannelStocks((prev) => {
            const map = new Map<string, ChannelStockItem>();
            prev.forEach((it) => map.set(it.sku.toUpperCase(), it));
            deltaRows.forEach((it) => map.set(it.sku.toUpperCase(), it));
            return Array.from(map.values()).sort((a, b) => {
              if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
              const pA = a.produk.toLowerCase();
              const pB = b.produk.toLowerCase();
              return pA < pB ? -1 : pA > pB ? 1 : 0;
            });
          });
        }
      } catch (err) {
        console.warn('Delta stock fetch failed:', err);
      }
    };

    const handleLogChange = (payload: any) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const row = payload?.new;
      if (!row?.sku || !isChannelZonePayload(row)) return;
      pendingSkus.add(row.sku);
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        updateDeltaStocks();
      }, 2000);
    };

    const unsubPeminjaman = globalRealtimeStore.subscribe('peminjaman', handlePeminjamanChange);
    const unsubLog = globalRealtimeStore.subscribe('log_produk', handleLogChange);

    return () => {
      isMounted = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (peminjamanTimer) clearTimeout(peminjamanTimer);
      unsubPeminjaman();
      unsubLog();
    };
  }, []);

  // Synchronize when catalog updates if channelStocks is still empty and not yet initialized
  useEffect(() => {
    if (!hasInitialLoadedRef.current && !isFetchingChannelStocksRef.current && channelStocks.length === 0 && productCatalog && productCatalog.length > 0) {
      loadChannelStocks();
    }
  }, [productCatalog]);

  // Remove Item from Cart
  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  // Clear Cart
  const handleClearCart = () => {
    setItems([]);
    onShowToast('Daftar barang dipinjam dikosongkan', 'info');
  };

  // Update Item field
  const handleItemChange = (id: string, updates: Partial<PeminjamanItemForm>) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...updates } : it))
    );
  };

  // Add / Scan SKU into Borrowing Cart (PhysicalScanInput)
  const handleScanOrAddProductToCart = async (rawInput: string) => {
    const rawTrimmed = String(rawInput || '').trim();
    if (!rawTrimmed) return;
    const cleanSku = rawTrimmed.toUpperCase();

    if (isCorruptedSku(cleanSku)) {
      onShowToast('Kode SKU tidak valid', 'warning');
      return;
    }

    let masterItem = catalogLookupMap.get(cleanSku);
    let lookup = lookupProductBySku(cleanSku, catalogLookupMap);

    // Live safety net: jika belum ada di cache lokal, cek ke master_produk Supabase
    if (!masterItem && !lookup.found) {
      try {
        const liveMatches = await searchActiveProductsLive(rawTrimmed);
        const exactLive = liveMatches.find((p) => String(p.k || (p as any).sku || '').trim().toUpperCase() === cleanSku);
        if (exactLive) {
          masterItem = exactLive;
          setExtraCatalogItems((prev) => {
            const exists = prev.some((p) => String(p.k || (p as any).sku || '').trim().toUpperCase() === cleanSku);
            return exists ? prev : [...prev, exactLive];
          });
          lookup = lookupProductBySku(cleanSku, [exactLive]);
        }
      } catch {
        // Fallback manual entry below
      }
    }

    const cs = channelStockSkuMap.get(cleanSku);
    if (!masterItem && !lookup.found && !cs) {
      onShowToast(`Produk dengan kode "${cleanSku}" tidak ditemukan di Master Produk`, 'warning');
      return;
    }

    const resolvedName = lookup.found
      ? lookup.nama_produk
      : resolveProductName(cleanSku, cs?.produk || cs?.nama_produk || cleanSku, masterItem);
    const resolvedSize = lookup.found
      ? (lookup.size || 'Default')
      : resolveProductDisplaySize(cleanSku, cs?.size, masterItem?.s || (masterItem?.size as string | undefined)) || 'Default';
    const resolvedLokasi = cs?.whLocStr || cs?.locStr || masterItem?.lokasi || 'Warehouse';
    const resolvedStok = cs
      ? (typeof cs.totalQty === 'number' ? cs.totalQty : ((cs.whQty || 0) + (cs.studioQty || 0) + (cs.shpQty || 0) + (cs.ttkQty || 0)))
      : (masterItem?.stokMap !== undefined ? Number(masterItem.stokMap) : 0);

    const alreadyIdx = items.findIndex((it) => String(it.sku || '').trim().toUpperCase() === cleanSku);
    if (alreadyIdx >= 0) {
      const target = items[alreadyIdx];
      const nextQty = (Number(target.qty) || 1) + 1;
      setItems((prev) =>
        prev.map((it, idx) => (idx === alreadyIdx ? { ...it, qty: nextQty } : it))
      );
      onShowToast(`+1 pcs: ${resolvedName} (${resolvedSize})`, 'success');
      return;
    }

    const newItem: PeminjamanItemForm = {
      id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sku: cleanSku,
      produk: resolvedName,
      size: resolvedSize,
      lokasi: resolvedLokasi,
      qty: 1,
      stokMap: Math.max(0, resolvedStok || 0),
      stokStudio: cs?.studioQty || masterItem?.stokStudio || 0,
      stokShp: cs?.shpQty || masterItem?.stokShp || 0,
      stokTtk: cs?.ttkQty || masterItem?.stokTtk || 0,
      selected: true,
    };

    setItems((prev) => [newItem, ...prev]);
    onShowToast(`Ditambahkan ke daftar pinjam: ${resolvedName} (${resolvedSize})`, 'success');
  };

  const formatBorrowKeperluanLabel = (targetStudioLabel: string): string => {
    const clean = String(targetStudioLabel || '').trim();
    if (!clean) return 'Lengkapi Display LIVE';
    if (/^Display\b/i.test(clean)) return `Lengkapi ${clean}`;
    if (/^Studio\s+Mix/i.test(clean)) return `Kebutuhan ${clean}`;
    return `Lengkapi Display ${clean}`;
  };

  const applyDisplayItemsToCart = (
    displayItems: DisplayBorrowCartItem[],
    targetStudioLabel: string,
    mode: 'replace' | 'merge_no_double'
  ) => {
    const formattedKeperluan = formatBorrowKeperluanLabel(targetStudioLabel);
    const buildMappedItem = (d: DisplayBorrowCartItem, idx: number): PeminjamanItemForm | null => {
      const cleanSku = String(d.sku || '').trim().toUpperCase();
      if (!cleanSku) return null;
      const master = catalogLookupMap.get(cleanSku);
      const cs = channelStockSkuMap.get(cleanSku);
      const resolvedName = resolveProductName(cleanSku, d.nama_produk, master);
      const resolvedSize =
        resolveProductDisplaySize(cleanSku, d.size, master?.s || (master?.size as string | undefined)) ||
        d.size ||
        'Default';
      return {
        id: `item-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
        sku: cleanSku,
        produk: resolvedName,
        size: resolvedSize,
        lokasi: d.lokasi || master?.lokasi || 'Warehouse',
        qty: Math.max(1, d.qty || 1),
        stokMap: 0,
        stokStudio: cs?.studioQty || 0,
        stokShp: cs?.shpQty || 0,
        stokTtk: cs?.ttkQty || 0,
        selected: true,
      };
    };

    if (mode === 'replace') {
      const nextItems = displayItems
        .map((d, idx) => buildMappedItem(d, idx))
        .filter((it): it is PeminjamanItemForm => it !== null);
      setItems(nextItems);
      setKeperluan(formattedKeperluan);
      setActiveTab('form');
      onShowToast(`${nextItems.length} barang (${formattedKeperluan}) siap di Form Peminjaman`, 'success');
      return;
    }

    let addedCount = 0;
    setItems((prev) => {
      const next = [...prev];
      displayItems.forEach((d, idx) => {
        const mapped = buildMappedItem(d, idx);
        if (!mapped) return;
        const existingIdx = next.findIndex(
          (it) => String(it.sku || '').trim().toUpperCase() === mapped.sku
        );
        if (existingIdx >= 0) {
          const curQty = Math.max(1, Number(next[existingIdx].qty) || 1);
          next[existingIdx] = {
            ...next[existingIdx],
            qty: Math.max(curQty, Number(mapped.qty) || 1),
          };
        } else {
          next.unshift(mapped);
          addedCount += 1;
        }
      });
      return next;
    });

    if (!keperluan.trim() || /^Lengkapi\s+/i.test(keperluan.trim())) {
      setKeperluan(formattedKeperluan);
    }
    setActiveTab('form');
    onShowToast(
      addedCount > 0
        ? `${addedCount} barang baru ditambahkan ke daftar pinjam (${formattedKeperluan})`
        : 'Seluruh SKU terpilih sudah ada di daftar pinjam (jumlah tidak digandakan)',
      'success'
    );
  };

  // Add missing Display LIVE products directly into Borrow Cart
  const handleAddDisplayItemsToCart = (displayItems: DisplayBorrowCartItem[], targetStudioLabel: string) => {
    if (!displayItems || displayItems.length === 0) return;

    const formattedKeperluan = formatBorrowKeperluanLabel(targetStudioLabel);
    const activeCartItems = items.filter(
      (it) => String(it.sku || '').trim() || String(it.produk || '').trim()
    );

    if (activeCartItems.length === 0) {
      applyDisplayItemsToCart(displayItems, targetStudioLabel, 'replace');
      return;
    }

    // Jika klik tombol Pinjam per 1 baris untuk keperluan yang sama, langsung cek anti-duplikat tanpa popup
    if (
      displayItems.length === 1 &&
      keperluan.trim().toLowerCase() === formattedKeperluan.trim().toLowerCase()
    ) {
      const cleanSku = String(displayItems[0].sku || '').trim().toUpperCase();
      const exists = activeCartItems.some(
        (it) => String(it.sku || '').trim().toUpperCase() === cleanSku
      );
      if (exists) {
        setActiveTab('form');
        onShowToast('Barang tersebut sudah ada di daftar pinjam', 'info');
        return;
      }
      applyDisplayItemsToCart(displayItems, targetStudioLabel, 'merge_no_double');
      return;
    }

    setPendingBorrowImport({
      displayItems,
      targetStudioLabel,
      formattedKeperluan,
    });
  };

  // Submit Peminjaman Form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaPeminjam.trim()) {
      onShowToast('Nama / PIC Peminjam wajib diisi', 'error');
      return;
    }
    if (!keperluan.trim()) {
      onShowToast('Keperluan peminjaman wajib diisi', 'error');
      return;
    }
    if (!tglPinjam) {
      onShowToast('Tanggal pinjam wajib diisi', 'error');
      return;
    }

    const validItems = items
      .filter((it) => it.produk.trim() && Number(it.qty) > 0)
      .map((it) => ({
        ...it,
        qty: Math.max(1, Number(it.qty) || 1),
      }));
    if (validItems.length === 0) {
      onShowToast('Pilih minimal 1 item produk yang valid', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const noSps = `SPS-${Date.now().toString().slice(-6)}`;
      const nowIso = new Date().toISOString();

      // Tandai bahwa SPS ini di-submit dari perangkat ini agar tidak memicu bunyi notifikasi sendiri
      globalRealtimeStore.markOrderSubmittedLocally(noSps);

      // 0. Tarik data lokasi rak gudang LIVE dari Supabase (stok_real_fisik) agar Picking List & WA Grup tidak pernah terjebak cache lokasi lama
      const uniqueSubmitSkus = Array.from(
        new Set(validItems.map((it) => String(it.sku || '').trim().toUpperCase()).filter(Boolean))
      );
      const liveStockMap: Record<string, StockRealtimeItem[]> = { ...realtimeSkuStocks };
      if (uniqueSubmitSkus.length > 0) {
        try {
          const freshStocks = await fetchStockForSkus(uniqueSubmitSkus);
          uniqueSubmitSkus.forEach((s) => {
            liveStockMap[s] = [];
          });
          freshStocks.forEach((stk) => {
            const key = String(stk.sku || '').trim().toUpperCase();
            if (!liveStockMap[key]) liveStockMap[key] = [];
            liveStockMap[key].push(stk);
          });
          setRealtimeSkuStocks((prev) => ({ ...prev, ...liveStockMap }));
        } catch (err) {
          console.warn('Gagal menarik stok live saat submit SPS, menggunakan fallback:', err);
        }
      }

      const resolveLiveLocationsForSku = (cleanSku: string, fallbackLokasi?: string) => {
        const stkRows = liveStockMap[cleanSku];
        if (Array.isArray(stkRows)) {
          const locMap = new Map<string, { lokasi: string; qty: number; area?: string }>();
          const emptyRacks: string[] = [];
          stkRows.forEach((stk) => {
            const loc = String(stk.lokasi || '').trim().toUpperCase();
            const qty = Number(stk.sisa_stok) || 0;
            if (!loc || loc === '-' || loc === '--' || !isWarehouseLocation(loc, stk.area)) return;
            if (qty > 0) {
              const existing = locMap.get(loc);
              if (existing) existing.qty += qty;
              else locMap.set(loc, { lokasi: loc, qty, area: stk.area });
            } else if (!emptyRacks.includes(loc)) {
              emptyRacks.push(loc);
            }
          });
          const sortedLocs = sortLocationsByChannelStrategy(
            Array.from(locMap.values()),
            'peminjaman'
          ).primaryLocs;
          if (sortedLocs.length > 0) {
            return {
              withQty: sortedLocs.map((l) => `${l.lokasi} (${l.qty} pcs)`).join(', '),
              rackOnly: sortedLocs.map((l) => l.lokasi).join(', '),
            };
          }
          const emptyLabel = emptyRacks.length > 0 ? `KOSONG (${emptyRacks.join(',')})` : 'KOSONG (0 pcs)';
          return { withQty: emptyLabel, rackOnly: emptyLabel };
        }

        const locs = getProductLocations(cleanSku, fallbackLokasi);
        if (locs.length > 0) {
          return {
            withQty: locs.map((l) => (l.qty && l.qty > 0 ? `${l.lokasi} (${l.qty} pcs)` : l.lokasi)).join(', '),
            rackOnly: locs.map((l) => l.lokasi).join(', '),
          };
        }
        const fb = fallbackLokasi && fallbackLokasi !== '-' && !fallbackLokasi.includes('BLOK F') ? fallbackLokasi : 'BLOK F';
        return { withQty: fb, rackOnly: fb };
      };

      const newRecord: PeminjamanRecord = {
        id: noSps,
        noPeminjaman: noSps,
        namaPeminjam: namaPeminjam.trim(),
        noWaPeminjam: noWaPeminjam.trim(),
        no_wa_peminjam: noWaPeminjam.trim(),
        keperluan: keperluan.trim(),
        tglPinjam,
        tanggal_pinjam: tglPinjam,
        estimasiKembali: estimasiKembali.trim() || undefined,
        timestamp: nowIso,
        status: 'Dipinjam',
        items: validItems.map((it) => {
          const rawSize = (it.size || '').trim();
          const cleanSize = (rawSize && rawSize !== '-') 
            ? rawSize 
            : (extractSizeFromSku(it.sku) !== '-' ? extractSizeFromSku(it.sku) : '-');
          const formattedNama = it.produk;
          const cleanSku = (it.sku || '').toUpperCase().trim();
          const resolvedLoc = resolveLiveLocationsForSku(cleanSku, it.lokasi);
          return {
            produk: formattedNama,
            sku: it.sku || `SKU-${it.produk.slice(0, 4).toUpperCase()}`,
            size: cleanSize,
            qty: it.qty,
            lokasi: resolvedLoc.withQty,
          };
        }),
        username: session?.username || 'Operator',
      };

      // 1. Save to Supabase with offline queue fallback
      let saveOk = false;
      try {
        saveOk = await savePeminjamanToSupabase(newRecord);
      } catch (err) {
        console.warn('Network error saving to Supabase:', err);
      }

      if (!saveOk) {
        savePendingOfflinePeminjaman(newRecord);
      }

      // Broadcast instant push notification event to Admin & Picker devices
      globalRealtimeStore.broadcastEvent('new_sps_request', {
        no_peminjaman: noSps,
        noPeminjaman: noSps,
        pic: newRecord.namaPeminjam,
        namaPeminjam: newRecord.namaPeminjam,
        keperluan: newRecord.keperluan,
        tanggal_pinjam: newRecord.tglPinjam,
        items: newRecord.items,
        created_at: nowIso,
      });

      // 2. Also create picking tasks in Supabase for Fulfillment
      try {
        const dateStr = nowIso.slice(2, 10).replace(/-/g, ''); // YYMMDD
        const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
        const generatedInvoice = `WA${dateStr}SPS${randomStr}`;
        globalRealtimeStore.markOrderSubmittedLocally(generatedInvoice);

        const pickingTasks: PickingListItem[] = validItems.map((it) => {
          const rawSize = (it.size || '').trim();
          const cleanSize = (rawSize && rawSize !== '-') 
            ? rawSize 
            : (extractSizeFromSku(it.sku) !== '-' ? extractSizeFromSku(it.sku) : '-');
          const formattedNama = it.produk;
          const cleanSku = (it.sku || '').toUpperCase().trim();
          const resolvedLoc = resolveLiveLocationsForSku(cleanSku, it.lokasi);
          return {
            invoice_picking: generatedInvoice,
            no_sj: noSps,
            tanggal: tglPinjam,
            tujuan: `SPS: ${namaPeminjam.trim()} - ${keperluan.trim()}`,
            sku: it.sku.toUpperCase(),
            nama_produk: formattedNama,
            size: cleanSize,
            qty_req: it.qty,
            qty_picked: 0,
            lokasi: resolvedLoc.rackOnly,
            status: 'PENDING',
            created_at: nowIso,
          };
        });
        await insertPickingListRowsToSupabase(pickingTasks);
      } catch (err) {
        console.warn('Gagal menambahkan ke picking_list Supabase', err);
      }

      // Notifikasi konfirmasi submit peminjaman khusus untuk Peminjam
      const totalSubmittedPcs = newRecord.items.reduce((sum, it) => sum + (Number(it.qty) || 1), 0);
      showPushNotification(`✅ Permintaan Peminjaman #${noSps} Berhasil Diajukan`, {
        body: `PIC: ${newRecord.namaPeminjam} • ${newRecord.keperluan} (${newRecord.items.length} SKU / ${totalSubmittedPcs} pcs) telah diteruskan ke Gudang & Picker.`,
        tag: `sps-submit-confirm-${noSps}`,
        page: 'peminjaman',
        requireInteraction: false,
      });

      // Update state & cache
      const updated = [newRecord, ...records.filter((r) => r.noPeminjaman !== noSps)];
      setRecords(updated);
      saveLocalPeminjamanRecords(updated);
      try {
        localStorage.setItem('wms_peminjaman_cache', JSON.stringify(updated));
      } catch {}

      // Clear draft upon successful save
      try {
        localStorage.removeItem('wms_peminjaman_active_draft');
      } catch {}

      // Open Surat Jalan preview modal for the newly created record
      setSelectedRecordForModal(newRecord);

      // Reset form
      const submittedBorrowerName = namaPeminjam.trim();
      const submittedPhone = noWaPeminjam.trim();
      setNamaPeminjam('');
      setNoWaPeminjam('');
      setKeperluan('');
      setEstimasiKembali('');
      setItems([]);

      // 3. Automatic WhatsApp Notifications (Picking List ke Grup Gudang & Notif Personal ke Peminjam)
      if (autoSendWa) {
        const fonnteConfig = getFonnteConfig();
        if (!fonnteConfig.token) {
          onShowToast(`Peminjaman ${noSps} disimpan! (Token Fonnte belum diatur di Pengaturan)`, 'warning');
        } else {
          onShowToast(`Peminjaman ${noSps} tersimpan! Mengirim WhatsApp otomatis...`, 'info');
          sendPeminjamanAutoWhatsApp(newRecord, {
            noWaPeminjam: submittedPhone,
            operatorName: session?.name || session?.username || 'Petugas WMS',
            sendGroup: Boolean(fonnteConfig.groupTarget),
            sendPersonal: Boolean(submittedPhone),
          }).then((res) => {
            const successParts: string[] = [];
            const failParts: string[] = [];

            if (res.group.attempted) {
              if (res.group.success) successParts.push('Grup Gudang (Picking List)');
              else failParts.push(`Grup gagal: ${res.group.message}`);
            } else if (!fonnteConfig.groupTarget) {
              failParts.push('Target grup gudang belum diatur');
            }

            if (res.personal.attempted) {
              if (res.personal.success) successParts.push(`Peminjam (${submittedBorrowerName})`);
              else failParts.push(`Pribadi gagal: ${res.personal.message}`);
            } else if (!submittedPhone) {
              failParts.push('No WA peminjam kosong');
            }

            if (successParts.length > 0) {
              onShowToast(`✅ WA Otomatis terkirim: ${successParts.join(' & ')}!`, 'success');
            }
            if (failParts.length > 0) {
              onShowToast(`Catatan WA: ${failParts.join(', ')}`, 'info');
            }
          }).catch((err) => {
            console.error('Failed auto-send WA', err);
            onShowToast('Gagal memproses pengiriman WhatsApp otomatis', 'error');
          });
        }
      } else {
        onShowToast(`Peminjaman ${noSps} berhasil disimpan ke Database!`, 'success');
      }

    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Gagal mengirim pengajuan peminjaman';
      onShowToast(errMsg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Export Channel Stock to CSV
  const handleExportStockCSV = () => {
    if (!canExportData) {
      onShowToast('Akses ditolak: Anda tidak memiliki izin untuk mengekspor data stok.', 'warning');
      return;
    }
    if (filteredStocks.length === 0) {
      onShowToast('Tidak ada data stok untuk diexport', 'warning');
      return;
    }

    let headers: string[] = [];
    let rows: (string | number)[][] = [];

    if (selectedChannel === 'ALL') {
      headers = ['PRODUK', 'SIZE', 'SKU', 'STUDIO (BLOK F)', 'SHOPEE (SHP)', 'TIKTOK (TTK)', 'IG LIVE (IGL)', 'TOTAL LIVE'];
      rows = filteredStocks.map((it) => [
        `"${it.produk.replace(/"/g, '""')}"`,
        `"${it.size}"`,
        `"${it.sku}"`,
        it.studioQty,
        it.shpQty,
        it.ttkQty,
        it.igQty || 0,
        it.studioQty + it.shpQty + it.ttkQty + (it.igQty || 0),
      ]);
    } else {
      const channelLabel =
        selectedChannel === 'STUDIO'
          ? 'STUDIO'
          : selectedChannel === 'SHOPEE'
          ? 'SHOPEE'
          : selectedChannel === 'TIKTOK'
          ? 'TIKTOK'
          : 'IG LIVE';
      headers = ['PRODUK', 'SIZE', 'SKU', `QTY ${channelLabel}`];
      rows = filteredStocks.map((it) => {
        const qty =
          selectedChannel === 'STUDIO'
            ? it.studioQty
            : selectedChannel === 'SHOPEE'
            ? it.shpQty
            : selectedChannel === 'TIKTOK'
            ? it.ttkQty
            : (it.igQty || 0);
        return [
          `"${it.produk.replace(/"/g, '""')}"`,
          `"${it.size}"`,
          `"${it.sku}"`,
          qty,
        ];
      });
    }

    const csvContent = '\uFEFF' + headers.join(',') + '\n' + rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stok_live_peminjaman_${selectedChannel.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Data stok peminjaman berhasil diexport ke CSV', 'success');
  };

  // Filter channel stocks (Strictly Studio, Shopee, and TikTok only)
  const deferredSearchStock = useDeferredValue(searchStock);
  const filteredStocks = useMemo(() => {
    const sTerm = deferredSearchStock.trim().toLowerCase();
    const sKeywords = sTerm ? sTerm.split(/\s+/).filter(Boolean) : [];

    return channelStocks.filter((it) => {
      // Channel / Area filter
      if (selectedChannel === 'STUDIO') {
        if (it.studioQty <= 0) return false;
      } else if (selectedChannel === 'SHOPEE') {
        if (it.shpQty <= 0) return false;
      } else if (selectedChannel === 'TIKTOK') {
        if (it.ttkQty <= 0) return false;
      } else if (selectedChannel === 'IGLIVE') {
        if ((it.igQty || 0) <= 0) return false;
      } else if (selectedChannel === 'ALL') {
        if ((it.studioQty || 0) + (it.shpQty || 0) + (it.ttkQty || 0) + (it.igQty || 0) <= 0) return false;
      }

      // Search query filter (Multi-keyword partial matching on SKU, Name, Size)
      if (sKeywords.length === 0) return true;
      const combined = `${it.sku} ${it.produk} ${it.size}`.toLowerCase();
      return sKeywords.every((kw) => combined.includes(kw));
    });
  }, [channelStocks, selectedChannel, deferredSearchStock]);

  // Riwayat View Mode, Status Filter, Sort, and Quick Return Modal State
  const [historyViewMode, setHistoryViewMode] = useState<'table' | 'card' | 'split'>(() => {
    try {
      const saved = sessionStorage.getItem('wms_peminjaman_riwayat_view_mode');
      if (saved === 'table' || saved === 'card' || saved === 'split') return saved;
    } catch {}
    return 'table';
  });
  const handleSetHistoryViewMode = (mode: 'table' | 'card' | 'split') => {
    setHistoryViewMode(mode);
    try {
      sessionStorage.setItem('wms_peminjaman_riwayat_view_mode', mode);
    } catch {}
  };
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | 'Dipinjam' | 'Dikembalikan' | 'OVERDUE'>('ALL');
  const [historySortBy, setHistorySortBy] = useState<'newest' | 'oldest' | 'status_active' | 'qty_desc'>('newest');
  const [selectedSplitRecordId, setSelectedSplitRecordId] = useState<string | null>(null);

  // Quick Return / Catat Tanggal Kembali Modal State
  const [returnModalRecord, setReturnModalRecord] = useState<PeminjamanRecord | null>(null);
  const [returnDateInput, setReturnDateInput] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [returnEstDateInput, setReturnEstDateInput] = useState<string>('');
  const [returnNoteInput, setReturnNoteInput] = useState<string>('');
  const [returnStatusInput, setReturnStatusInput] = useState<'Dikembalikan' | 'Dipinjam'>('Dikembalikan');
  const [isSavingReturn, setIsSavingReturn] = useState<boolean>(false);

  // Helper to compute loan duration & overdue status
  const getLoanDurationInfo = (rec: PeminjamanRecord) => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const pinjamStr = (rec.tglPinjam || rec.tanggal_pinjam || '').slice(0, 10);
    const kembaliStr = (rec.tglKembali || rec.tanggal_kembali || '').slice(0, 10);
    const estStr = (rec.estimasiKembali || '').slice(0, 10);
    const isReturned = rec.status === 'Dikembalikan';

    let daysElapsed = 0;
    if (pinjamStr) {
      const startMs = new Date(`${pinjamStr}T00:00:00`).getTime();
      const endRef = isReturned && kembaliStr ? kembaliStr : todayStr;
      const endMs = new Date(`${endRef}T00:00:00`).getTime();
      if (!isNaN(startMs) && !isNaN(endMs)) {
        daysElapsed = Math.max(0, Math.round((endMs - startMs) / 86400000));
      }
    }

    let isOverdue = false;
    if (!isReturned) {
      if (estStr && todayStr > estStr) {
        isOverdue = true;
      } else if (!estStr && daysElapsed > 3) {
        isOverdue = true;
      }
    }

    const durationLabel = isReturned
      ? kembaliStr
        ? daysElapsed === 0
          ? 'Kembali di hari yang sama'
          : `Durasi pinjam ${daysElapsed} hari`
        : 'Sudah dikembalikan'
      : daysElapsed === 0
      ? 'Dipinjam hari ini'
      : `Sudah ${daysElapsed} hari dipinjam`;

    return {
      pinjamStr,
      kembaliStr,
      estStr,
      isReturned,
      daysElapsed,
      isOverdue,
      durationLabel,
    };
  };

  // Summary metrics across all records
  const historySummaryMetrics = useMemo(() => {
    let totalDocs = records.length;
    let totalPcs = 0;
    let activeDocs = 0;
    let activePcs = 0;
    let returnedDocs = 0;
    let returnedPcs = 0;
    let overdueDocs = 0;

    records.forEach((rec) => {
      const pcs = (rec.items || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
      totalPcs += pcs;
      const info = getLoanDurationInfo(rec);
      if (info.isReturned) {
        returnedDocs++;
        returnedPcs += pcs;
      } else {
        activeDocs++;
        activePcs += pcs;
        if (info.isOverdue) overdueDocs++;
      }
    });

    return { totalDocs, totalPcs, activeDocs, activePcs, returnedDocs, returnedPcs, overdueDocs };
  }, [records]);

  // Filter & Sort history records
  const deferredSearchHistory = useDeferredValue(searchHistory);
  const filteredHistory = useMemo(() => {
    const q = deferredSearchHistory.trim().toLowerCase();
    const keywords = q ? q.split(/\s+/).filter(Boolean) : [];

    const filtered = records.filter((rec) => {
      const info = getLoanDurationInfo(rec);
      if (historyStatusFilter === 'Dipinjam' && info.isReturned) return false;
      if (historyStatusFilter === 'Dikembalikan' && !info.isReturned) return false;
      if (historyStatusFilter === 'OVERDUE' && !info.isOverdue) return false;

      if (!keywords.length) return true;
      let combined = `${rec.noPeminjaman || ''} ${rec.namaPeminjam || ''} ${rec.keperluan || ''} ${rec.tglPinjam || ''} ${rec.tglKembali || ''} ${rec.tanggal_kembali || ''} ${rec.estimasiKembali || ''} ${rec.catatanKembali || ''} ${rec.status || ''} ${rec.username || ''}`;
      if (Array.isArray(rec.items)) {
        for (let i = 0; i < rec.items.length; i++) {
          const it = rec.items[i];
          combined += ` ${it.produk || ''} ${it.sku || ''} ${it.size || ''} ${it.lokasi || ''}`;
        }
      }
      const combinedLower = combined.toLowerCase();
      return keywords.every((kw) => combinedLower.includes(kw));
    });

    return [...filtered].sort((a, b) => {
      if (historySortBy === 'status_active') {
        const aRet = a.status === 'Dikembalikan' ? 1 : 0;
        const bRet = b.status === 'Dikembalikan' ? 1 : 0;
        if (aRet !== bRet) return aRet - bRet;
      } else if (historySortBy === 'qty_desc') {
        const aQty = (a.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0);
        const bQty = (b.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0);
        if (bQty !== aQty) return bQty - aQty;
      }
      const tA = new Date(a.timestamp || a.tglPinjam || 0).getTime() || 0;
      const tB = new Date(b.timestamp || b.tglPinjam || 0).getTime() || 0;
      return historySortBy === 'oldest' ? tA - tB : tB - tA;
    });
  }, [records, deferredSearchHistory, historyStatusFilter, historySortBy]);

  // Export History to CSV
  const handleExportHistoryCSV = () => {
    if (filteredHistory.length === 0) {
      onShowToast('Tidak ada data riwayat peminjaman untuk diexport', 'warning');
      return;
    }
    const headers = [
      'NO SPS',
      'WAKTU PENGAJUAN',
      'PIC PEMINJAM',
      'NO WA',
      'KEPERLUAN',
      'TGL PINJAM',
      'TARGET KEMBALI',
      'TGL KEMBALI AKTUAL',
      'DURASI (HARI)',
      'STATUS',
      'CATATAN KEMBALI',
      'SKU',
      'NAMA PRODUK',
      'SIZE',
      'QTY',
      'LOKASI',
      'PETUGAS',
    ];
    const rows: (string | number)[][] = [];
    filteredHistory.forEach((rec) => {
      const info = getLoanDurationInfo(rec);
      const itemsList = Array.isArray(rec.items) && rec.items.length > 0 ? rec.items : [{ produk: '-', sku: '-', size: '-', qty: 0, lokasi: '-' }];
      itemsList.forEach((it) => {
        rows.push([
          `"${(rec.noPeminjaman || '').replace(/"/g, '""')}"`,
          `"${rec.timestamp ? new Date(rec.timestamp).toLocaleString('id-ID') : '-'}"`,
          `"${(rec.namaPeminjam || '').replace(/"/g, '""')}"`,
          `"${(rec.noWaPeminjam || rec.no_wa_peminjam || '').replace(/"/g, '""')}"`,
          `"${(rec.keperluan || '').replace(/"/g, '""')}"`,
          `"${info.pinjamStr || '-'}"`,
          `"${info.estStr || '-'}"`,
          `"${info.kembaliStr || '-'}"`,
          info.daysElapsed,
          `"${rec.status || 'Dipinjam'}"`,
          `"${(rec.catatanKembali || '').replace(/"/g, '""')}"`,
          `"${(it.sku || '').replace(/"/g, '""')}"`,
          `"${String(it.produk || '').replace(/"/g, '""')}"`,
          `"${String(it.size || '-')}"`,
          Number(it.qty) || 0,
          `"${String(it.lokasi || '-').replace(/"/g, '""')}"`,
          `"${(rec.username || 'System').replace(/"/g, '""')}"`,
        ]);
      });
    });

    const csvContent = '\uFEFF' + headers.join(',') + '\n' + rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `riwayat_peminjaman_sps_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Data riwayat peminjaman berhasil diexport ke CSV!', 'success');
  };

  // Calculate totals
  const totalStockItems = filteredStocks.length;
  const totalStockPcs = useMemo(() => {
    return filteredStocks.reduce((acc, curr) => {
      if (selectedChannel === 'STUDIO') return acc + curr.studioQty;
      if (selectedChannel === 'SHOPEE') return acc + curr.shpQty;
      if (selectedChannel === 'TIKTOK') return acc + curr.ttkQty;
      if (selectedChannel === 'IGLIVE') return acc + (curr.igQty || 0);
      return acc + curr.studioQty + curr.shpQty + curr.ttkQty + (curr.igQty || 0);
    }, 0);
  }, [filteredStocks, selectedChannel]);

  // WhatsApp Message Generator
  const generateWaMessage = (record: PeminjamanRecord, type: 'personal' | 'grup', customPhone?: string) => {
    if (type === 'personal') {
      return generatePeminjamanPersonalMessage(record, session?.name || session?.username);
    } else {
      const phone = customPhone || record.noWaPeminjam || record.no_wa_peminjam;
      return generatePeminjamanGroupMessage(record, session?.name || session?.username, phone);
    }
  };

  // Send WhatsApp Text via Fonnte with Web fallback & clipboard copy
  const handleSendWa = async (record: PeminjamanRecord, type: 'personal' | 'grup', customTargetPhone?: string) => {
    const config = getFonnteConfig();
    const isPersonal = type === 'personal';
    let target = isPersonal
      ? (customTargetPhone || modalWaPeminjam || record.noWaPeminjam || record.no_wa_peminjam || '')
      : config.groupTarget;

    if (isPersonal && !target.trim()) {
      const prompted = prompt('Masukkan nomor WhatsApp PIC Peminjam (Cth: 0812... / 628...):', '');
      if (prompted && prompted.trim()) {
        target = prompted.trim();
        record.noWaPeminjam = target;
        record.no_wa_peminjam = target;
        setModalWaPeminjam(target);
      }
    }

    let recordToUse = record;
    if (!isPersonal && Array.isArray(record.items) && record.items.length > 0) {
      const skus = Array.from(new Set(record.items.map((it) => String(it.sku || '').trim().toUpperCase()).filter(Boolean)));
      if (skus.length > 0) {
        try {
          const freshStocks = await fetchStockForSkus(skus);
          const liveMap: Record<string, StockRealtimeItem[]> = {};
          skus.forEach((s) => { liveMap[s] = []; });
          freshStocks.forEach((stk) => {
            const key = String(stk.sku || '').trim().toUpperCase();
            if (!liveMap[key]) liveMap[key] = [];
            liveMap[key].push(stk);
          });
          setRealtimeSkuStocks((prev) => ({ ...prev, ...liveMap }));
          recordToUse = {
            ...record,
            items: record.items.map((it) => {
              const cleanSku = String(it.sku || '').trim().toUpperCase();
              const stkList = liveMap[cleanSku] || [];
              const locMap = new Map<string, { lokasi: string; qty: number; area?: string }>();
              const emptyRacks: string[] = [];
              stkList.forEach((stk) => {
                const loc = String(stk.lokasi || '').trim().toUpperCase();
                const qty = Number(stk.sisa_stok) || 0;
                if (!loc || loc === '-' || loc === '--' || !isWarehouseLocation(loc, stk.area)) return;
                if (qty > 0) {
                  const prev = locMap.get(loc);
                  if (prev) prev.qty += qty;
                  else locMap.set(loc, { lokasi: loc, qty, area: stk.area });
                } else if (!emptyRacks.includes(loc)) {
                  emptyRacks.push(loc);
                }
              });
              const sorted = sortLocationsByChannelStrategy(
                Array.from(locMap.values()),
                'peminjaman'
              ).primaryLocs;
              const freshLoc = sorted.length > 0
                ? sorted.map((l) => `${l.lokasi} (${l.qty} pcs)`).join(', ')
                : (emptyRacks.length > 0 ? `KOSONG (${emptyRacks.join(',')})` : 'KOSONG (0 pcs)');
              return { ...it, lokasi: freshLoc };
            }),
          };
        } catch (err) {
          console.warn('Gagal menyegarkan lokasi sebelum kirim WA grup SPS:', err);
        }
      }
    }

    const text = generateWaMessage(recordToUse, type, target);

    // Always copy text to clipboard as safety net
    try {
      await navigator.clipboard.writeText(text);
    } catch {}

    if (!config.token) {
      onShowToast(`Pesan disalin ke clipboard! (Token Fonnte belum diatur di Pengaturan)`, 'warning');
      if (target) {
        window.open(getWhatsAppWebUrl(target, text), '_blank');
      }
      return;
    }

    if (!target) {
      if (isPersonal) {
        onShowToast('Nomor tujuan PIC belum diisi. Pesan disalin ke clipboard.', 'warning');
      } else {
        onShowToast('Nomor target grup gudang belum diatur di Pengaturan. Pesan disalin ke clipboard.', 'warning');
      }
      return;
    }

    setIsSendingWaType(type);
    try {
      const res = await sendFonnteMessage(target, text, config.token);
      if (res.success) {
        setCopiedWaType(type);
        onShowToast(`✅ Pesan WhatsApp (${isPersonal ? 'Notif Peminjam' : 'Picking List Grup'}) berhasil dikirim via Fonnte!`, 'success');
        setTimeout(() => setCopiedWaType(null), 3000);
      } else {
        throw new Error(res.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error menghubungi API Fonnte';
      onShowToast(`Gagal kirim via Fonnte: ${msg}. (Pesan telah disalin)`, 'error');
    } finally {
      setIsSendingWaType(null);
    }
  };

  // Print Surat Jalan SPS (Standar QR Code #OUT [invoice_picking] Shopee -> auto-sync Tugas Picking saat scan WA)
  const handlePrintSJ = async (record: PeminjamanRecord) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      onShowToast('Popup terblokir, izinkan popup browser untuk cetak PDF', 'warning');
      return;
    }

    printWindow.document.open();
    printWindow.document.write(
      '<!DOCTYPE html><html><head><title>Menyiapkan SPS...</title></head><body style="font-family:sans-serif;padding:24px;color:#334155;">Menyiapkan Surat Peminjaman &amp; QR Code #OUT...</body></html>'
    );
    printWindow.document.close();

    const totalQty = (record.items || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
    const itemsRows = (record.items || [])
      .map(
        (it, idx) => `
      <tr>
        <td style="text-align:center; padding: 6px; border: 1px solid #cbd5e1;">${idx + 1}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: bold;">${it.produk}</td>
        <td style="text-align:center; padding: 6px; border: 1px solid #cbd5e1;">${it.size}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-family: monospace;">${it.sku}</td>
        <td style="text-align:center; padding: 6px; border: 1px solid #cbd5e1; font-weight: bold;">${it.qty}</td>
      </tr>
    `
      )
      .join('');

    let invCode = '';
    try {
      const ensured = await ensurePickingInvoiceForSjSupabase(
        record.noPeminjaman,
        record.namaPeminjam || 'Peminjaman SPS',
        (record.items || []).map((it) => ({
          sku: it.sku,
          nama_produk: it.produk || it.sku,
          size: it.size || '-',
          lokasi: it.lokasi || '-',
          qty_req: Number(it.qty) || 1,
        }))
      );
      invCode = ensured.invoice_picking || '';
    } catch (err) {
      console.warn('Gagal memastikan invoice_picking SPS:', err);
    }

    const qrPayload = invCode ? `#OUT ${invCode}` : `#OUT ${record.noPeminjaman}`;
    let qrDataUrl = '';
    try {
      qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 140,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
    } catch (err) {
      console.warn('Gagal membuat QR lokal SPS:', err);
    }

    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Surat Peminjaman Sementara - ${record.noPeminjaman}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; padding: 20px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; gap: 16px; }
          .logo-title { font-size: 20px; font-weight: 800; color: #0f172a; }
          .logo-sub { font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; }
          .qr-box { border: 2px solid #0f172a; padding: 6px; width: 132px; text-align: center; background: #fff; flex-shrink: 0; }
          .info-table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 13px; }
          .info-table td { padding: 4px 0; vertical-align: top; }
          .label { width: 160px; color: #64748b; font-weight: 600; }
          .items-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 12px; }
          .items-table th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px 6px; text-align: left; text-transform: uppercase; font-size: 11px; }
          .items-table tfoot td { background: #f8fafc; border: 1px solid #cbd5e1; padding: 7px 6px; font-weight: 800; }
          .footer-sign { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; text-align: center; margin-top: 40px; font-size: 12px; }
          .sign-box { height: 65px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="logo-title" style="display: flex; align-items: center; gap: 8px;">
              <img src="/logo.svg" alt="Logo" referrerPolicy="no-referrer" style="height: 28px; object-fit: contain;" onerror="this.style.display='none'" />
              <span>WMS</span>
            </div>
            <div class="logo-sub">Surat Peminjaman Sementara (SPS)</div>
            ${invCode ? `<div style="font-family: monospace; font-size: 12px; font-weight: 800; color: #0f172a; margin-top: 6px;">INVOICE PICKING: ${invCode}</div>` : ''}
            <div style="font-size: 10px; color: #475569; margin-top: 4px;">Scan QR kanan atas saat kirim scan keluar via WA (<b>${qrPayload}</b>) agar Tugas Picking otomatis selesai.</div>
          </div>
          <div class="qr-box">
            ${qrDataUrl ? `<img src="${qrDataUrl}" width="84" height="84" alt="${qrPayload}" style="display:block; margin:0 auto;" />` : ''}
            <div style="font-size:8px; font-weight:700; color:#475569; text-transform:uppercase; margin-top:3px;">Scan WA:</div>
            <div style="font-family:monospace; font-size:8.5px; font-weight:900; color:#0f172a; word-break:break-all; line-height:1.2;">${qrPayload}</div>
          </div>
        </div>

        <table class="info-table">
          <tr><td class="label">No Peminjaman</td><td><b>${record.noPeminjaman}</b></td></tr>
          ${invCode ? `<tr><td class="label">Invoice Picking</td><td><b style="font-family:monospace;">${invCode}</b></td></tr>` : ''}
          <tr><td class="label">Tanggal Pengajuan</td><td>${new Date(record.timestamp).toLocaleString('id-ID')}</td></tr>
          <tr><td class="label">Nama / PIC Peminjam</td><td><b>${record.namaPeminjam}</b></td></tr>
          <tr><td class="label">Keperluan</td><td>${record.keperluan}</td></tr>
          <tr><td class="label">Tanggal Peminjaman</td><td>${record.tglPinjam || '-'}</td></tr>
          ${record.estimasiKembali ? `<tr><td class="label">Target Kembali</td><td>${record.estimasiKembali}</td></tr>` : ''}
          ${(record.tglKembali || record.tanggal_kembali) ? `<tr><td class="label">Tanggal Dikembalikan</td><td><b>${record.tglKembali || record.tanggal_kembali}</b></td></tr>` : ''}
          ${record.catatanKembali ? `<tr><td class="label">Catatan Pengembalian</td><td>${record.catatanKembali}</td></tr>` : ''}
          <tr><td class="label">Status Dokumen</td><td><b style="color:#059669;">${record.status}</b></td></tr>
        </table>

        <table class="items-table">
          <thead>
            <tr>
              <th style="width:40px; text-align:center;">No</th>
              <th>Nama Produk</th>
              <th style="width:70px; text-align:center;">Size</th>
              <th style="width:140px;">SKU</th>
              <th style="width:65px; text-align:center;">Qty</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRows}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="4" style="text-align:right; text-transform:uppercase; font-size:11px; color:#475569;">Total Qty</td>
              <td style="text-align:center;">${totalQty}</td>
            </tr>
          </tfoot>
        </table>

        <div class="footer-sign">
          <div>
            <div>Peminjam / PIC</div>
            <div class="sign-box"></div>
            <div>( ${record.namaPeminjam} )</div>
          </div>
          <div>
            <div>Petugas Gudang / Scanner</div>
            <div class="sign-box"></div>
            <div>( ${session?.username || 'Petugas WMS'} )</div>
          </div>
          <div>
            <div>Kepala Gudang / Admin</div>
            <div class="sign-box"></div>
            <div>( .......................... )</div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Open Quick Return Date & Notes Modal
  const handleOpenReturnModal = (rec: PeminjamanRecord, defaultStatus?: 'Dikembalikan' | 'Dipinjam') => {
    if (!canEditData) {
      onShowToast('Akses ditolak: Anda tidak memiliki izin untuk mengubah status & tanggal kembali.', 'warning');
      return;
    }
    const targetStatus = defaultStatus || (rec.status === 'Dipinjam' ? 'Dikembalikan' : 'Dikembalikan');
    setReturnModalRecord(rec);
    setReturnStatusInput(targetStatus);
    setReturnDateInput(rec.tglKembali || rec.tanggal_kembali || new Date().toISOString().slice(0, 10));
    setReturnEstDateInput(rec.estimasiKembali || '');
    setReturnNoteInput(rec.catatanKembali || '');
  };

  // Save Return Date & Notes from Quick Modal
  const handleSaveReturnModal = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!returnModalRecord) return;
    if (!canEditData) {
      onShowToast('Akses ditolak: Anda tidak memiliki izin untuk menyimpan status pengembalian.', 'warning');
      return;
    }

    const no = returnModalRecord.noPeminjaman || returnModalRecord.id || '';
    const isReturning = returnStatusInput === 'Dikembalikan';
    const finalReturnDate = isReturning
      ? (returnDateInput.trim() || new Date().toISOString().slice(0, 10))
      : undefined;
    const finalEstDate = returnEstDateInput.trim() || undefined;
    const finalNote = returnNoteInput.trim() || undefined;

    setIsSavingReturn(true);
    try {
      const updatedRecord: PeminjamanRecord = {
        ...returnModalRecord,
        status: returnStatusInput,
        tglKembali: finalReturnDate,
        tanggal_kembali: finalReturnDate,
        estimasiKembali: finalEstDate,
        catatanKembali: finalNote,
      };

      const updatedList = records.map((r) =>
        (r.noPeminjaman === no || r.id === no) ? updatedRecord : r
      );
      setRecords(updatedList);
      saveLocalPeminjamanRecords(updatedList);
      try {
        localStorage.setItem('wms_peminjaman_cache', JSON.stringify(updatedList));
      } catch {}

      if (selectedRecordForModal && (selectedRecordForModal.noPeminjaman === no || selectedRecordForModal.id === no)) {
        setSelectedRecordForModal(updatedRecord);
      }

      if (isReturning && no) {
        await returnPeminjamanSupabase(no, finalReturnDate, finalNote || '', updatedRecord);
      } else {
        await savePeminjamanToSupabase(updatedRecord);
      }

      onShowToast(
        isReturning
          ? `✅ Peminjaman ${no} ditandai Dikembalikan pada tanggal ${finalReturnDate}!`
          : `Status peminjaman ${no} diperbarui menjadi Dipinjam.`,
        'success'
      );
      setReturnModalRecord(null);
    } catch (err: any) {
      console.error('Error saving return date:', err);
      onShowToast('Gagal menyimpan tanggal pengembalian', 'error');
    } finally {
      setIsSavingReturn(false);
    }
  };

  // Toggle return status (Opens Return Date Modal when marking as Dikembalikan, or opens modal to edit/revert)
  const handleToggleReturn = async (recordId: string) => {
    if (!canEditData) {
      onShowToast('Akses ditolak: Anda tidak memiliki izin untuk mengubah status peminjaman.', 'warning');
      return;
    }
    const target = records.find((r) => r.id === recordId || r.noPeminjaman === recordId);
    if (!target) return;
    handleOpenReturnModal(target, target.status === 'Dipinjam' ? 'Dikembalikan' : 'Dikembalikan');
  };

  // Open Edit Modal
  const handleStartEdit = (rec: PeminjamanRecord) => {
    if (!canEditData) {
      onShowToast('Akses ditolak: Anda tidak memiliki izin untuk mengedit data peminjaman.', 'warning');
      return;
    }
    setEditingRecord(JSON.parse(JSON.stringify(rec)));
    setEditProductSearch('');
    setShowEditProductDropdown(false);
  };

  // Add Item in Edit Modal
  const handleAddItemInEdit = (prod?: any) => {
    if (!editingRecord) return;
    const cleanSku = (prod?.sku || '').trim().toUpperCase();
    const cleanSize = prod?.size || (cleanSku ? extractSizeFromSku(cleanSku) : '-');
    const newItem: PeminjamanItemForm = {
      id: `edit-item-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      produk: prod?.nama_produk || prod?.nama || prod?.produk || '',
      sku: cleanSku,
      size: cleanSize && cleanSize !== '-' ? cleanSize : '-',
      qty: 1,
      lokasi: prod?.lokasi || 'BLOK F',
      stokMap: 0,
      stokStudio: 0,
      stokShp: 0,
      stokTtk: 0,
    };
    setEditingRecord({
      ...editingRecord,
      items: [...(editingRecord.items || []), newItem],
    });
    setEditProductSearch('');
    setShowEditProductDropdown(false);
  };

  // Update Item field in Edit Modal
  const handleUpdateItemInEdit = (index: number, field: string, value: any) => {
    if (!editingRecord || !editingRecord.items) return;
    const nextItems = [...editingRecord.items];
    nextItems[index] = { ...nextItems[index], [field]: value };
    setEditingRecord({ ...editingRecord, items: nextItems });
  };

  // Remove Item in Edit Modal
  const handleDeleteItemInEdit = (index: number) => {
    if (!editingRecord || !editingRecord.items) return;
    if (editingRecord.items.length <= 1) {
      onShowToast('Peminjaman minimal harus memiliki 1 barang!', 'warning');
      return;
    }
    const nextItems = editingRecord.items.filter((_, i) => i !== index);
    setEditingRecord({ ...editingRecord, items: nextItems });
  };

  // Save Edit to Supabase & Local Cache
  const handleSaveEdit = async () => {
    if (!canEditData) {
      onShowToast('Akses ditolak: Anda tidak memiliki izin untuk menyimpan perubahan peminjaman.', 'warning');
      return;
    }
    if (!editingRecord) return;
    const no = editingRecord.noPeminjaman || editingRecord.id;
    if (!no) return;

    if (!editingRecord.namaPeminjam?.trim()) {
      onShowToast('Nama peminjam wajib diisi!', 'warning');
      return;
    }

    if (!editingRecord.items || editingRecord.items.length === 0) {
      onShowToast('Daftar barang tidak boleh kosong!', 'warning');
      return;
    }

    for (const it of editingRecord.items) {
      if (!it.qty || Number(it.qty) <= 0) {
        onShowToast(`Qty barang "${it.produk || it.sku}" harus lebih dari 0!`, 'warning');
        return;
      }
    }

    setIsSavingEdit(true);
    showGlobalLoading('Menyimpan perubahan peminjaman...');
    try {
      const ok = await updatePeminjamanInSupabase(editingRecord);
      if (!ok) throw new Error('Gagal memperbarui data di Supabase');

      const updated = records.map((r) =>
        (r.noPeminjaman === no || r.id === no) ? editingRecord : r
      );
      setRecords(updated);
      saveLocalPeminjamanRecords(updated);
      try {
        localStorage.setItem('wms_peminjaman_cache', JSON.stringify(updated));
      } catch {}

      if (selectedRecordForModal && (selectedRecordForModal.noPeminjaman === no || selectedRecordForModal.id === no)) {
        setSelectedRecordForModal(editingRecord);
      }

      onShowToast(`Data peminjaman ${no} berhasil diperbarui!`, 'success');
      setEditingRecord(null);
    } catch (err: any) {
      console.error('Save edit error:', err);
      onShowToast(err.message || 'Gagal menyimpan perubahan', 'error');
    } finally {
      setIsSavingEdit(false);
      hideGlobalLoading();
    }
  };

  // Delete Record from Supabase & Local Cache
  const handleDeleteRecord = async (rec: PeminjamanRecord) => {
    if (!canDeleteData) {
      onShowToast('Akses ditolak: Anda tidak memiliki izin untuk menghapus data peminjaman.', 'warning');
      return;
    }
    const no = rec.noPeminjaman || rec.id;
    if (!no) return;

    setIsDeleting(true);
    showGlobalLoading('Menghapus data peminjaman...');
    try {
      const ok = await deletePeminjamanFromSupabase(no);
      if (!ok) throw new Error('Gagal menghapus data dari Supabase');

      const updated = records.filter((r) => r.noPeminjaman !== no && r.id !== no);
      setRecords(updated);
      saveLocalPeminjamanRecords(updated);
      try {
        localStorage.setItem('wms_peminjaman_cache', JSON.stringify(updated));
      } catch {}

      if (selectedRecordForModal && (selectedRecordForModal.noPeminjaman === no || selectedRecordForModal.id === no)) {
        setSelectedRecordForModal(null);
      }
      setDeleteConfirmRecord(null);

      onShowToast(`Data peminjaman ${no} berhasil dihapus!`, 'success');
    } catch (err: any) {
      console.error('Delete error:', err);
      onShowToast(err.message || 'Gagal menghapus peminjaman', 'error');
    } finally {
      setIsDeleting(false);
      hideGlobalLoading();
    }
  };

  return (
    <div id="peminjamanContainer" className="flex-1 p-2 sm:p-4 w-full max-w-full w-full space-y-3 sm:space-y-2">
      {/* Tabs Peminjaman Sementara — Unified Sliding Pill */}
      <MobileExpandingTabs<'form' | 'stok' | 'display_live' | 'studio_mixmatch' | 'riwayat'>
        ariaLabel="Tab Peminjaman Sementara"
        activeId={activeTab}
        onChange={setActiveTab}
        expandOnMobile={false}
        items={[
          {
            id: 'form',
            label: 'Form Pengajuan',
            shortLabel: 'Form',
            desktopLabel: 'Form Pengajuan',
            icon: FileText,
            buttonId: 'tab-peminjaman-form',
          },
          {
            id: 'stok',
            label: 'Stok Live',
            shortLabel: 'Stok',
            desktopLabel: 'Stok Live',
            icon: Layers,
            badge: totalStockPcs,
            buttonId: 'tab-peminjaman-stok',
          },
          ...(canAccessDisplayLive
            ? [
                {
                  id: 'display_live' as const,
                  label: 'Display LIVE',
                  shortLabel: 'Display',
                  desktopLabel: 'Display LIVE',
                  icon: Tv,
                  buttonId: 'tab-peminjaman-display-live',
                },
              ]
            : []),
          ...(canAccessStudioMixMatch
            ? [
                {
                  id: 'studio_mixmatch' as const,
                  label: 'Studio Mix & Match',
                  shortLabel: 'Styling',
                  desktopLabel: 'Studio Mix & Match',
                  icon: Sparkles,
                  buttonId: 'tab-peminjaman-studio-mixmatch',
                },
              ]
            : []),
          {
            id: 'riwayat',
            label: 'Riwayat Peminjaman',
            shortLabel: 'Riwayat',
            desktopLabel: 'Riwayat Peminjaman',
            icon: Clock,
            badge: records.length,
            buttonId: 'tab-peminjaman-riwayat',
          },
        ]}
      />

      {/* Main 2-Panel Split Container for Desktop & Responsive Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-5 items-start">
        {/* LEFT COLUMN: FORM PENGAJUAN (Visible in 'form' tab or on lg screens when not on riwayat/display_live) */}
        <div
          className={`lg:col-span-6 xl:col-span-7 bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-2 sm:p-3 shadow-xs space-y-2 ${
            activeTab === 'stok'
              ? 'hidden lg:block'
              : activeTab === 'riwayat' || activeTab === 'display_live' || activeTab === 'studio_mixmatch'
              ? 'hidden'
              : 'block'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 rounded-lg">
                <FileText className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                  Form Pengajuan Peminjaman Sementara
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pengajuan barang untuk Live TikTok, Shopee, Foto Studio, dan Warehouse
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFullRefresh}
              className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              title="Refresh Stok & Data SPS"
            >
              <RefreshCw className={`w-3 h-3 text-blue-600 dark:text-blue-400 ${loadingStock ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider font-mono">
              1. INFORMASI PEMINJAM (DIVISI LIVE / STUDIO)
            </div>

            {/* PIC, No WA & Keperluan Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap truncate">
                    Nama / PIC Peminjam <span className="text-primary-500">*</span>
                  </label>
                  {session && (
                    <button
                      type="button"
                      onClick={() => {
                        const myName = session.name || session.username;
                        setNamaPeminjam(myName);
                        const match = localUsers.find((u) => u.username === session.username);
                        if (match?.phone) {
                          setNoWaPeminjam(match.phone);
                        } else if (session.no_hp) {
                          setNoWaPeminjam(session.no_hp);
                        }
                      }}
                      className="text-[10.5px] text-indigo-600 dark:text-indigo-400 hover:underline font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Saya Sendiri
                    </button>
                  )}
                </div>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    list="pic-peminjam-datalist"
                    value={namaPeminjam}
                    onChange={(e) => handleNamaPeminjamChange(e.target.value)}
                    placeholder="Contoh: Sarah / Host Live"
                    className="w-full h-10 pl-9 pr-3 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                  <datalist id="pic-peminjam-datalist">
                    {localUsers.map((u, idx) => (
                      <option key={idx} value={u.name || u.username}>
                        {u.role ? `(${u.role})` : ''} {u.phone ? `- WA: ${u.phone}` : ''}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label
                    className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap truncate"
                    title="Untuk kirim notifikasi WhatsApp otomatis"
                  >
                    No. WhatsApp
                  </label>
                </div>
                <div className="relative">
                  <Smartphone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    value={noWaPeminjam}
                    onChange={(e) => setNoWaPeminjam(e.target.value)}
                    placeholder="081234567890"
                    className="w-full h-10 pl-9 pr-3 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-mono font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                </div>
              </div>

              <div>
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap truncate">
                    Keperluan Peminjaman <span className="text-primary-500">*</span>
                  </label>
                </div>
                <input
                  type="text"
                  required
                  value={keperluan}
                  onChange={(e) => setKeperluan(e.target.value)}
                  placeholder="Contoh: Live TikTok / Shopee / Studio"
                  className="w-full h-10 px-3 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                />
              </div>
            </div>

            {/* Tanggal Pinjam & Rencana Tanggal Kembali */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <div className="min-h-[24px] mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                    Tanggal Pinjam <span className="text-primary-500">*</span>
                  </label>
                </div>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={tglPinjam}
                    onChange={(e) => setTglPinjam(e.target.value)}
                    className="w-full h-10 pl-9 pr-3 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                </div>
              </div>

              <div>
                <div className="min-h-[24px] mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap truncate">
                    Rencana Kembali
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {[
                      { label: 'Hari Ini', days: 0 },
                      { label: 'Besok', days: 1 },
                      { label: '+3 Hr', days: 3 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          const base = tglPinjam ? new Date(`${tglPinjam}T00:00:00`) : new Date();
                          base.setDate(base.getDate() + preset.days);
                          setEstimasiKembali(base.toISOString().slice(0, 10));
                        }}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-950/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="relative">
                  <CalendarClock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={estimasiKembali}
                    min={tglPinjam || undefined}
                    onChange={(e) => setEstimasiKembali(e.target.value)}
                    className="w-full h-10 pl-9 pr-8 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                  {estimasiKembali && (
                    <button
                      type="button"
                      onClick={() => setEstimasiKembali('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title="Kosongkan rencana tanggal kembali"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Cart Item Peminjaman (Unified Scan / Search + Cart Rows) */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>2. Daftar Barang Dipinjam</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRefreshCatalog()}
                    className="flex items-center gap-1 text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 px-2 py-0.5 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
                    title="Segarkan katalog produk"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{combinedMasterCatalog.length} Produk</span>
                  </button>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    {items.length} Barang &bull; {items.reduce((acc, it) => acc + Math.max(0, Number(it.qty) || 0), 0)} Pcs
                  </span>
                  {items.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCart}
                      className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
              </div>

              {/* Single Scan / Search Input */}
              <div>
                <PhysicalScanInput
                  onScan={handleScanOrAddProductToCart}
                  products={combinedMasterCatalog}
                  placeholder="Ketik nama produk, SKU, atau scan barcode..."
                />
              </div>

              {/* Cart Items List */}
              <div className="space-y-2" id="itemContainer">
                {items.length === 0 ? (
                  <div className="text-center py-8 px-4 text-slate-400 dark:text-slate-500 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                    <ShoppingBag className="w-9 h-9 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <div className="font-semibold text-slate-600 dark:text-slate-300 text-xs">
                      Belum ada barang yang akan dipinjam
                    </div>
                    <div className="text-[11px] mt-0.5">
                      Ketik nama produk, SKU, atau scan barcode untuk menambah ke daftar pinjam.
                    </div>
                  </div>
                ) : (
                  items.map((item, index) => {
                    const displaySize =
                      item.size && item.size !== '-'
                        ? item.size
                        : extractSizeFromSku(item.sku) !== '-'
                        ? extractSizeFromSku(item.sku)
                        : 'Default';

                    return (
                      <div
                        key={item.id}
                        className="p-3 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded-xl transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          {/* Product Name, SKU & Size */}
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px] flex items-center justify-center font-bold shrink-0 mt-0.5">
                              {index + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-slate-900 dark:text-slate-100 text-xs leading-snug break-words">
                                {item.produk || item.sku}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10.5px] font-mono">
                                <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                                  {item.sku}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold">
                                  Size: {displaySize}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Qty Stepper + Delete */}
                          <div className="flex items-center justify-end gap-2 shrink-0 pl-7 sm:pl-0">
                            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#131d31] overflow-hidden w-28">
                              <button
                                type="button"
                                onClick={() => handleItemChange(item.id, { qty: Math.max(1, (Number(item.qty) || 1) - 1) })}
                                className="px-2.5 py-1.5 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
                                aria-label="Kurangi jumlah"
                              >
                                −
                              </button>
                              <NumberInput
                                min={1}
                                value={item.qty ?? 1}
                                selectOnFocus
                                onValueChange={(val) => handleItemChange(item.id, { qty: Math.max(1, val) })}
                                className="w-full min-w-[28px] text-center bg-transparent border-none outline-none text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => handleItemChange(item.id, { qty: (Number(item.qty) || 0) + 1 })}
                                className="px-2.5 py-1.5 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
                                aria-label="Tambah jumlah"
                              >
                                +
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.id)}
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Hapus dari daftar"
                              aria-label="Hapus barang"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Automatic WhatsApp Notification Banner */}
            <div className="p-3 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start sm:items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0">
                  <Share2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <span>Notifikasi Otomatis WhatsApp</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    Kirim daftar ambil ke Grup Gudang &amp; info peminjaman ke WA {namaPeminjam.trim() || 'Peminjam'}.
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto px-2.5 py-1.5 bg-white dark:bg-[#131d31] border border-emerald-500/30 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-200 shadow-2xs">
                <input
                  type="checkbox"
                  checked={autoSendWa}
                  onChange={(e) => setAutoSendWa(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span>Kirim WA Otomatis</span>
              </label>
            </div>

            {/* Action Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting || items.length === 0}
                className="w-full py-2.5 sm:py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md shadow-indigo-600/20 text-xs sm:text-sm tracking-wide flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer text-center leading-tight"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Ajukan Peminjaman ({items.reduce((acc, it) => acc + Math.max(0, Number(it.qty) || 0), 0)} Pcs)</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* RIGHT COLUMN: STOK TERSEDIA (Visible in 'stok' tab or on lg screens when not on riwayat/display_live) */}
        <div
          className={`lg:col-span-6 xl:col-span-5 bg-white dark:bg-[#09090b] rounded-2xl border border-slate-200 dark:border-slate-800/80 p-2 sm:p-3 shadow-xs space-y-2 ${
            activeTab === 'form'
              ? 'hidden lg:block'
              : activeTab === 'riwayat' || activeTab === 'display_live' || activeTab === 'studio_mixmatch'
              ? 'hidden'
              : 'block'
          }`}
        >
          {/* Channel Header & Refresh */}
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider font-mono">
                  {selectedChannel === 'STUDIO'
                    ? '📍 STOK TERSEDIA DI STUDIO (BLOK F)'
                    : selectedChannel === 'SHOPEE'
                    ? '🧡 STOK TERSEDIA DI SHOPEE (SHP)'
                    : selectedChannel === 'TIKTOK'
                    ? '🖤 STOK TERSEDIA DI TIKTOK (TTK)'
                    : selectedChannel === 'IGLIVE'
                    ? '📸 STOK TERSEDIA DI IG LIVE (IGL)'
                    : '🌐 GABUNGAN STOK (STUDIO / SHP / TTK / IGL)'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                Total: <b className="text-slate-800 dark:text-slate-200">{totalStockItems} SKU</b> &bull; <b className="text-blue-600 dark:text-blue-400">{totalStockPcs} Pcs Tersedia</b>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {canExportData && (
                <button
                  type="button"
                  onClick={handleExportStockCSV}
                  title="Export Stok ke CSV"
                  className="p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 text-xs transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  loadChannelStocks(true);
                  onRefreshCatalog();
                }}
                title="Sinkronisasi Stok Real-Time Database"
                className={`p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 text-xs transition-colors cursor-pointer ${
                  loadingStock ? 'animate-spin text-blue-600 dark:text-blue-400' : ''
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Segmented Channel & Location Buttons (5-tabs including SEMUA) */}
          <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100/90 dark:bg-[#0b1324] border border-slate-200/80 dark:border-slate-800/80 rounded-xl text-[10px] sm:text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSelectedChannel('STUDIO')}
              className={`py-1.5 rounded-lg transition-all text-center cursor-pointer ${
                selectedChannel === 'STUDIO'
                  ? 'bg-blue-600 text-white font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              📍 Studio
            </button>
            <button
              type="button"
              onClick={() => setSelectedChannel('SHOPEE')}
              className={`py-1.5 rounded-lg transition-all text-center cursor-pointer ${
                selectedChannel === 'SHOPEE'
                  ? 'bg-amber-600 text-white font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              🧡 Shopee
            </button>
            <button
              type="button"
              onClick={() => setSelectedChannel('TIKTOK')}
              className={`py-1.5 rounded-lg transition-all text-center cursor-pointer ${
                selectedChannel === 'TIKTOK'
                  ? 'bg-slate-900 dark:bg-slate-700 text-white font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              🖤 TikTok
            </button>
            <button
              type="button"
              onClick={() => setSelectedChannel('IGLIVE')}
              className={`py-1.5 rounded-lg transition-all text-center cursor-pointer ${
                selectedChannel === 'IGLIVE'
                  ? 'bg-rose-600 text-white font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              📸 IG Live
            </button>
            <button
              type="button"
              onClick={() => setSelectedChannel('ALL')}
              className={`py-1.5 rounded-lg transition-all text-center cursor-pointer ${
                selectedChannel === 'ALL'
                  ? 'bg-indigo-600 text-white font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              🌐 Semua
            </button>
          </div>

          {/* Guide Callout Box */}
          <div className="px-3 py-2 bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 rounded-xl text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
            <span className="shrink-0 mt-0.5">💡</span>
            <p className="leading-snug">
              <b>Acuan Peminjam Divisi Live:</b> Daftar barang yang sudah tersedia di channel/lokasi terpilih. Anda dapat meminjam langsung atau menghindari pengajuan ganda.
            </p>
          </div>

          {/* Search stock input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchStock}
              onChange={(e) => setSearchStock(e.target.value)}
              placeholder="Cari nama produk / SKU..."
              className="w-full h-10 pl-9 pr-3 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
            />
          </div>

          {/* Table of Available Stocks */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto">
            {/* MOBILE APP LIST (< md) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/70">
              {loadingStock ? (
                <div className="p-6 text-center text-slate-400 italic text-xs flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Memuat stok real-time dari Database...</span>
                </div>
              ) : filteredStocks.length === 0 ? (
                <div className="p-8 text-center text-slate-400 dark:text-slate-500 text-xs space-y-1">
                  <div className="font-semibold text-slate-600 dark:text-slate-300">Stok Kosong pada Filter Ini</div>
                  <div className="text-[11px]">
                    {deferredSearchStock.trim()
                      ? `Tidak ditemukan produk yang cocok dengan "${deferredSearchStock}"`
                      : 'Belum ada barang fisik yang tercatat di channel/lokasi ini.'}
                  </div>
                </div>
              ) : (
                filteredStocks.slice(0, displayLimit).map((stk, idx) => {
                  const displayQty =
                    selectedChannel === 'STUDIO'
                      ? stk.studioQty
                      : selectedChannel === 'SHOPEE'
                      ? stk.shpQty
                      : selectedChannel === 'TIKTOK'
                      ? stk.ttkQty
                      : (stk.igQty || 0);
                  const totalLive =
                    (stk.studioQty || 0) +
                    (stk.shpQty || 0) +
                    (stk.ttkQty || 0) +
                    (stk.igQty || 0);

                  return (
                    <div key={`m_${stk.sku}_${stk.size || ''}_${idx}`} className="px-3.5 py-2.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug break-words">
                            {stk.produk}
                            {stk.size && stk.size !== 'Default' && (
                              <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded font-mono text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 leading-none">
                                {stk.size}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">{stk.sku}</div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                            {selectedChannel === 'ALL' ? totalLive : displayQty}
                          </div>
                          <div className="text-[9.5px] font-sans uppercase text-slate-400">
                            {selectedChannel === 'ALL' ? 'Total' : selectedChannel}
                          </div>
                        </div>
                      </div>

                      {selectedChannel === 'ALL' && (
                        <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-1.5 text-center font-mono text-[11px] tabular-nums">
                          <div>
                            <div className="text-[9px] font-sans font-bold text-blue-600 dark:text-blue-400">Studio</div>
                            <div className={stk.studioQty > 0 ? 'font-bold text-slate-800 dark:text-slate-100' : 'text-slate-300 dark:text-slate-600'}>{stk.studioQty || 0}</div>
                          </div>
                          <div>
                            <div className="text-[9px] font-sans font-bold text-amber-600 dark:text-amber-400">SHP</div>
                            <div className={stk.shpQty > 0 ? 'font-bold text-slate-800 dark:text-slate-100' : 'text-slate-300 dark:text-slate-600'}>{stk.shpQty || 0}</div>
                          </div>
                          <div>
                            <div className="text-[9px] font-sans font-bold text-slate-600 dark:text-slate-300">TTK</div>
                            <div className={stk.ttkQty > 0 ? 'font-bold text-slate-800 dark:text-slate-100' : 'text-slate-300 dark:text-slate-600'}>{stk.ttkQty || 0}</div>
                          </div>
                          <div>
                            <div className="text-[9px] font-sans font-bold text-rose-600 dark:text-rose-400">IGL</div>
                            <div className={(stk.igQty || 0) > 0 ? 'font-bold text-slate-800 dark:text-slate-100' : 'text-slate-300 dark:text-slate-600'}>{stk.igQty || 0}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* DESKTOP TABLE (>= md) */}
            <table className="hidden md:table w-full text-left text-xs border-collapse font-sans">
              <thead className="bg-slate-50 dark:bg-[#0b1324] text-slate-500 dark:text-slate-400 text-[10px] font-bold uppercase tracking-wider sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800">
                {selectedChannel === 'ALL' ? (
                  <tr>
                    <th className="p-2.5">Produk &amp; SKU</th>
                    <th className="p-2.5 text-center w-10">Size</th>
                    <th className="p-2.5 text-center w-11 text-blue-600 dark:text-blue-400">Studio</th>
                    <th className="p-2.5 text-center w-11 text-amber-600 dark:text-amber-400">SHP</th>
                    <th className="p-2.5 text-center w-11 text-slate-700 dark:text-slate-300">TTK</th>
                    <th className="p-2.5 text-center w-11 text-rose-600 dark:text-rose-400">IGL</th>
                    <th className="p-2.5 text-center w-12 text-indigo-600 dark:text-indigo-400">Total</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="p-2.5">Produk &amp; SKU</th>
                    <th className="p-2.5 text-center w-12">Size</th>
                    <th className="p-2.5 text-center w-14">
                      {selectedChannel === 'STUDIO'
                        ? 'Studio'
                        : selectedChannel === 'SHOPEE'
                        ? 'Shopee'
                        : selectedChannel === 'TIKTOK'
                        ? 'TikTok'
                        : 'IG Live'}
                    </th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {loadingStock ? (
                  <tr>
                    <td colSpan={selectedChannel === 'ALL' ? 7 : 3} className="p-6 text-center text-slate-400 italic text-xs">
                      <div className="flex items-center justify-center gap-2">
                        <RefreshCw className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                        <span>Memuat stok real-time dari Database...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredStocks.length === 0 ? (
                  <tr>
                    <td colSpan={selectedChannel === 'ALL' ? 7 : 3} className="p-8 text-center text-slate-400 dark:text-slate-500 text-xs">
                      <div className="flex flex-col items-center justify-center gap-1.5 py-2">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          {selectedChannel === 'STUDIO'
                            ? '📍 Stok Studio Kosong (0 Pcs)'
                            : selectedChannel === 'SHOPEE'
                            ? '🧡 Stok Shopee Kosong (0 Pcs)'
                            : selectedChannel === 'TIKTOK'
                            ? '🖤 Stok TikTok Kosong (0 Pcs)'
                            : selectedChannel === 'IGLIVE'
                            ? '📸 Stok IG Live Kosong (0 Pcs)'
                            : 'Stok Kosong pada Filter Ini'}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                          {deferredSearchStock.trim()
                            ? `Tidak ditemukan produk yang cocok dengan "${deferredSearchStock}"`
                            : 'Belum ada barang fisik yang tercatat di channel/lokasi ini.'}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <>
                  {filteredStocks.slice(0, displayLimit).map((stk, idx) => {
                    const displayQty =
                      selectedChannel === 'STUDIO'
                        ? stk.studioQty
                        : selectedChannel === 'SHOPEE'
                        ? stk.shpQty
                        : selectedChannel === 'TIKTOK'
                        ? stk.ttkQty
                        : (stk.igQty || 0);

                    const totalLive =
                      (stk.studioQty || 0) +
                      (stk.shpQty || 0) +
                      (stk.ttkQty || 0) +
                      (stk.igQty || 0);

                    if (selectedChannel === 'ALL') {
                      return (
                        <tr
                          key={`${stk.sku}_${stk.size || ''}_all_${idx}`}
                          className="hover:bg-slate-50/80 dark:hover:bg-[#131d31]/50 transition-colors group"
                        >
                          <td className="p-2.5">
                            <div className="font-bold text-slate-800 dark:text-slate-200 whitespace-normal break-words leading-tight text-xs">
                              {stk.produk}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-0.5">
                              <span className="font-semibold text-slate-600 dark:text-slate-300">{stk.sku}</span>
                            </div>
                            {/* Channel Stock Badges displayed ONLY in Tab Semua */}
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {stk.studioQty > 0 && (
                                <span className="inline-flex items-center text-[9px] px-1.5 py-0.5 bg-blue-500/15 text-blue-700 dark:text-blue-300 rounded font-mono font-bold border border-blue-500/20">
                                  📍 Studio: {stk.studioQty}
                                </span>
                              )}
                              {stk.shpQty > 0 && (
                                <span className="inline-flex items-center text-[9px] px-1.5 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 rounded font-mono font-bold border border-amber-500/20">
                                  🧡 Shopee: {stk.shpQty}
                                </span>
                              )}
                              {stk.ttkQty > 0 && (
                                <span className="inline-flex items-center text-[9px] px-1.5 py-0.5 bg-slate-900 text-white dark:bg-slate-800 dark:text-slate-200 rounded font-mono font-bold">
                                  🖤 TikTok: {stk.ttkQty}
                                </span>
                              )}
                              {(stk.igQty || 0) > 0 && (
                                <span className="inline-flex items-center text-[9px] px-1.5 py-0.5 bg-rose-500/15 text-rose-700 dark:text-rose-300 rounded font-mono font-bold border border-rose-500/20">
                                  📸 IG Live: {stk.igQty}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded font-bold">
                              {stk.size}
                            </span>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className={`font-mono text-xs font-bold ${stk.studioQty > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'}`}>
                              {stk.studioQty || 0}
                            </span>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className={`font-mono text-xs font-bold ${stk.shpQty > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}>
                              {stk.shpQty || 0}
                            </span>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className={`font-mono text-xs font-bold ${stk.ttkQty > 0 ? 'text-slate-800 dark:text-slate-200 font-extrabold' : 'text-slate-300 dark:text-slate-600'}`}>
                              {stk.ttkQty || 0}
                            </span>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className={`font-mono text-xs font-bold ${(stk.igQty || 0) > 0 ? 'text-rose-600 dark:text-rose-400 font-extrabold' : 'text-slate-300 dark:text-slate-600'}`}>
                              {stk.igQty || 0}
                            </span>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                              {totalLive}
                            </span>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr
                        key={`${stk.sku}_${stk.size || ''}_${idx}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-[#131d31]/50 transition-colors group"
                      >
                        <td className="p-2.5">
                          <div className="font-bold text-slate-800 dark:text-slate-200 whitespace-normal break-words leading-tight text-xs">
                            {stk.produk}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-0.5">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">{stk.sku}</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <span className="font-mono text-[10px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded font-bold">
                            {stk.size}
                          </span>
                        </td>
                        <td className="p-2.5 text-center">
                          {displayQty > 0 ? (
                            <span className="font-mono text-xs font-extrabold text-blue-600 dark:text-blue-400">
                              {displayQty}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50">
                              Sold
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredStocks.length > displayLimit && (
                    <tr>
                      <td colSpan={selectedChannel === 'ALL' ? 7 : 3} className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => setDisplayLimit((prev) => prev + 30)}
                          className="px-2 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors cursor-pointer"
                        >
                          Tampilkan Lebih Banyak ({filteredStocks.length - displayLimit} baris lagi)
                        </button>
                      </td>
                    </tr>
                  )}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* FULL WIDTH: DISPLAY LIVE (Lazy Visited Keep-Alive for chocolive & Admin/Warehouse) */}
        {(hasVisitedDisplayLive || activeTab === 'display_live') && canAccessDisplayLive && (
          <div className={activeTab === 'display_live' ? 'col-span-12' : 'hidden'}>
            <LiveDisplayTab
              session={session}
              mergedCatalog={combinedMasterCatalog}
              channelStocks={channelStocks}
              loadingChannelStock={loadingStock}
              canViewWarehouseStock={canViewWarehousePickingInfo}
              onRefreshChannelStock={() => loadChannelStocks(true)}
              onAddProductsToBorrowCart={handleAddDisplayItemsToCart}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {/* FULL WIDTH: STUDIO MIX & MATCH (Lazy Visited Keep-Alive for Styling / FD / Live / Warehouse) */}
        {(hasVisitedStudioMixMatch || activeTab === 'studio_mixmatch') && canAccessStudioMixMatch && (
          <div className={activeTab === 'studio_mixmatch' ? 'col-span-12' : 'hidden'}>
            <StudioMixMatchTab
              session={session}
              mergedCatalog={combinedMasterCatalog}
              channelStocks={channelStocks}
              loadingChannelStock={loadingStock}
              canViewWarehouseStock={canViewWarehousePickingInfo}
              onRefreshChannelStock={() => loadChannelStocks(true)}
              onAddProductsToBorrowCart={handleAddDisplayItemsToCart}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {/* FULL WIDTH: RIWAYAT PENGAJUAN (Visible in 'riwayat' tab) */}
        {activeTab === 'riwayat' && (
          <div className="col-span-12 bg-white dark:bg-[#09090b] rounded-2xl border border-slate-200 dark:border-slate-800/80 p-3 sm:p-4 shadow-xs space-y-3">
            {/* Top Header & KPI Cards */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Riwayat Peminjaman &amp; Pengembalian Barang (SPS)</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Pantau status barang dipinjam, catat tanggal kembali aktual, cetak Surat Jalan, dan kirim WA Fonnte.
                </p>
              </div>

              {/* View Mode Switcher + Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleFullRefresh}
                  className="py-1.5 px-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                  title="Segarkan Data Riwayat SPS"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 ${loadingStock ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>

                {canExportData && (
                  <button
                    type="button"
                    onClick={handleExportHistoryCSV}
                    className="py-1.5 px-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                    title="Export Riwayat Peminjaman ke CSV/Excel"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Export CSV</span>
                  </button>
                )}

                {/* Unified 3-Mode View Switcher */}
                <div className="flex border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => handleSetHistoryViewMode('table')}
                    className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      historyViewMode === 'table'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <Table className="w-3.5 h-3.5" />
                    <span>Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetHistoryViewMode('card')}
                    className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 transition-colors cursor-pointer ${
                      historyViewMode === 'card'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Kartu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetHistoryViewMode('split')}
                    className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 transition-colors cursor-pointer ${
                      historyViewMode === 'split'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Panel Rapi</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4 Interactive KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => setHistoryStatusFilter('ALL')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  historyStatusFilter === 'ALL'
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-700 ring-1 ring-indigo-500/30'
                    : 'bg-slate-50/80 dark:bg-[#0b1324] border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Dokumen SPS
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg sm:text-xl font-extrabold font-mono text-slate-900 dark:text-white">
                    {historySummaryMetrics.totalDocs}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {historySummaryMetrics.totalPcs} pcs
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setHistoryStatusFilter('Dipinjam')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  historyStatusFilter === 'Dipinjam'
                    ? 'bg-amber-50/80 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700 ring-1 ring-amber-500/30'
                    : 'bg-slate-50/80 dark:bg-[#0b1324] border-slate-200 dark:border-slate-800 hover:border-amber-300'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>Masih Dipinjam</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg sm:text-xl font-extrabold font-mono text-amber-700 dark:text-amber-300">
                    {historySummaryMetrics.activeDocs}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400">
                    {historySummaryMetrics.activePcs} pcs aktif
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setHistoryStatusFilter('Dikembalikan')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  historyStatusFilter === 'Dikembalikan'
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 ring-1 ring-emerald-500/30'
                    : 'bg-slate-50/80 dark:bg-[#0b1324] border-slate-200 dark:border-slate-800 hover:border-emerald-300'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>Sudah Dikembalikan</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg sm:text-xl font-extrabold font-mono text-emerald-700 dark:text-emerald-300">
                    {historySummaryMetrics.returnedDocs}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {historySummaryMetrics.returnedPcs} pcs selesai
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setHistoryStatusFilter('OVERDUE')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  historyStatusFilter === 'OVERDUE'
                    ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-400 dark:border-rose-700 ring-1 ring-rose-500/30'
                    : 'bg-slate-50/80 dark:bg-[#0b1324] border-slate-200 dark:border-slate-800 hover:border-rose-300'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>Lewat Target / &gt;3 Hari</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg sm:text-xl font-extrabold font-mono text-rose-600 dark:text-rose-400">
                    {historySummaryMetrics.overdueDocs}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    perlu follow-up
                  </span>
                </div>
              </button>
            </div>

            {/* Filter & Search Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/90 dark:bg-[#0b1324] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800">
              {/* Status Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap">
                {(
                  [
                    { id: 'ALL', label: `Semua (${historySummaryMetrics.totalDocs})` },
                    { id: 'Dipinjam', label: `Dipinjam (${historySummaryMetrics.activeDocs})` },
                    { id: 'Dikembalikan', label: `Dikembalikan (${historySummaryMetrics.returnedDocs})` },
                    { id: 'OVERDUE', label: `Lewat Waktu (${historySummaryMetrics.overdueDocs})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setHistoryStatusFilter(pill.id)}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                      historyStatusFilter === pill.id
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {/* Sort & Search */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    value={historySortBy}
                    onChange={(e) => setHistorySortBy(e.target.value as any)}
                    className="bg-transparent font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer text-xs"
                  >
                    <option value="newest">Terbaru</option>
                    <option value="oldest">Terlama</option>
                    <option value="status_active">Status Dipinjam Dulu</option>
                    <option value="qty_desc">Jumlah Barang Terbanyak</option>
                  </select>
                </div>

                <div className="relative flex-1 sm:w-72">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchHistory}
                    onChange={(e) => setSearchHistory(e.target.value)}
                    placeholder="Cari No SPS, PIC, SKU, produk, catatan..."
                    className="w-full pl-8 pr-7 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                  {searchHistory && (
                    <button
                      type="button"
                      onClick={() => setSearchHistory('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs italic bg-slate-50 dark:bg-[#0b1324] rounded-xl border border-slate-200 dark:border-slate-800">
                Tidak ada data riwayat peminjaman yang cocok dengan filter / pencarian saat ini.
              </div>
            ) : historyViewMode === 'table' ? (
              /* ============================================================
               * MODE 1: VERSI TABEL (SPREADSHEET PROPORTIONAL TABLE VIEW)
               * ============================================================ */
              <div className="w-full overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 shadow-2xs">
                {/* MOBILE APP LIST (< md) */}
                <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHistory.map((rec) => {
                    const info = getLoanDurationInfo(rec);
                    const totalPcs = (rec.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);
                    const waPhone = rec.noWaPeminjam || rec.no_wa_peminjam || '';

                    return (
                      <div
                        key={`m_${rec.id || rec.noPeminjaman}`}
                        className={`px-3.5 py-3 space-y-2.5 ${
                          info.isOverdue ? 'bg-rose-50/25 dark:bg-rose-950/15' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setSelectedRecordForModal(rec)}
                              className="font-mono text-[13px] font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer text-left"
                            >
                              {rec.noPeminjaman}
                            </button>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Pinjam: <b className="font-mono text-slate-700 dark:text-slate-200">{info.pinjamStr || '-'}</b>
                              {rec.username && <span> · {rec.username}</span>}
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                              info.isReturned
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                                : info.isOverdue
                                ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700'
                                : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                            }`}
                          >
                            {rec.status || 'Dipinjam'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            {rec.namaPeminjam || '-'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {rec.keperluan || 'Peminjaman'}
                          </span>
                          <span className={`text-[11px] font-semibold ${info.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                            {info.durationLabel}
                          </span>
                        </div>

                        {/* Compact Items Summary */}
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 px-2.5 py-2 space-y-1">
                          <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-500">
                            <span>Rincian Barang</span>
                            <span className="font-mono text-indigo-600 dark:text-indigo-400">
                              {rec.items?.length || 0} SKU · {totalPcs} Pcs
                            </span>
                          </div>
                          {(rec.items || []).slice(0, 3).map((it, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate text-slate-800 dark:text-slate-200">
                                {it.produk} {it.size && it.size !== 'Default' ? `(${it.size})` : ''}
                              </span>
                              <span className="font-mono font-bold text-slate-700 dark:text-slate-200 shrink-0">x{it.qty}</span>
                            </div>
                          ))}
                          {(rec.items?.length || 0) > 3 && (
                            <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                              +{(rec.items?.length || 0) - 3} item lainnya (klik Detail)
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="text-slate-500">
                            {info.isReturned ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                Kembali: <b className="font-mono">{info.kembaliStr || 'Tercatat'}</b>
                              </span>
                            ) : info.estStr ? (
                              <span className={info.isOverdue ? 'text-rose-600 font-bold' : ''}>
                                Target: <b className="font-mono">{info.estStr}</b>
                              </span>
                            ) : null}
                          </div>
                          {waPhone && (
                            <button
                              type="button"
                              onClick={() => handleSendWa(rec, 'personal', waPhone)}
                              className="inline-flex items-center gap-1 text-[10.5px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                            >
                              <Phone className="w-3 h-3" />
                              {waPhone}
                            </button>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {canEditData && (
                            <button
                              type="button"
                              onClick={() => handleOpenReturnModal(rec, 'Dikembalikan')}
                              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                info.isReturned
                                  ? 'border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-emerald-600 text-white'
                              }`}
                            >
                              <CalendarCheck className="w-3.5 h-3.5" />
                              {info.isReturned ? 'Ubah Kembali' : 'Catat Kembali'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedRecordForModal(rec)}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-indigo-600" />
                            Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintSJ(rec)}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5 text-blue-600" />
                            SJ
                          </button>
                          {canViewWarehousePickingInfo && (
                            <button
                              type="button"
                              onClick={() => handleSendWa(rec, 'grup')}
                              className="h-8 px-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              WA
                            </button>
                          )}
                          {canEditData && (
                            <button
                              type="button"
                              onClick={() => handleStartEdit(rec)}
                              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-500 cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteData && (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmRecord(rec)}
                              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-rose-500 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* DESKTOP TABLE (>= md) */}
                <table className="hidden md:table w-full text-left border-collapse table-auto lg:table-fixed [&_th]:overflow-hidden [&_td]:overflow-hidden">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="p-3 lg:w-[15%]">No. SPS &amp; Waktu</th>
                      <th className="p-3 lg:w-[18%]">Peminjam &amp; Keperluan</th>
                      <th className="p-3 lg:w-[29%]">Rincian Barang ({filteredHistory.reduce((acc, r) => acc + (r.items?.length || 0), 0)} SKU)</th>
                      <th className="p-3 lg:w-[23%]">Status &amp; Tanggal Kembali</th>
                      <th className="p-3 lg:w-[15%] text-right">Aksi &amp; Dokumen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                    {filteredHistory.map((rec) => {
                      const info = getLoanDurationInfo(rec);
                      const totalPcs = (rec.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);
                      const waPhone = rec.noWaPeminjam || rec.no_wa_peminjam || '';

                      return (
                        <tr
                          key={rec.id || rec.noPeminjaman}
                          className={`align-top transition-colors ${
                            info.isOverdue
                              ? 'bg-rose-50/20 dark:bg-rose-950/10 hover:bg-rose-50/40 dark:hover:bg-rose-950/20'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          {/* COL 1: NO SPS & WAKTU */}
                          <td className="p-3 space-y-1.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setSelectedRecordForModal(rec)}
                                className="font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                title="Klik untuk lihat Surat Jalan & WA"
                              >
                                {rec.noPeminjaman}
                              </button>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>Pinjam: <b className="text-slate-700 dark:text-slate-200 font-mono">{info.pinjamStr || '-'}</b></span>
                            </div>
                            {rec.timestamp && (
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                                Input: {new Date(rec.timestamp).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                              </div>
                            )}
                            {rec.username && (
                              <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                Petugas: <span className="font-semibold text-slate-600 dark:text-slate-300">{rec.username}</span>
                              </div>
                            )}
                          </td>

                          {/* COL 2: PEMINJAM & KEPERLUAN */}
                          <td className="p-3 space-y-1.5">
                            <div className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <span className="truncate" title={rec.namaPeminjam}>{rec.namaPeminjam || '-'}</span>
                            </div>
                            <div className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 max-w-full truncate">
                              {rec.keperluan || 'Peminjaman'}
                            </div>
                            {waPhone && (
                              <div className="pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleSendWa(rec, 'personal', waPhone)}
                                  className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                                  title="Kirim WA ke PIC Peminjam"
                                >
                                  <Phone className="w-2.5 h-2.5 shrink-0" />
                                  <span>{waPhone}</span>
                                </button>
                              </div>
                            )}
                          </td>

                          {/* COL 3: RINCIAN BARANG */}
                          <td className="p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold font-mono bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70">
                                {rec.items?.length || 0} SKU &middot; {totalPcs} Pcs
                              </span>
                            </div>
                            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 border border-slate-200/80 dark:border-slate-800 rounded-lg bg-slate-50/60 dark:bg-slate-800/30 max-h-40 overflow-y-auto">
                              {(rec.items || []).map((it, idx) => (
                                <div key={idx} className="px-2.5 py-1.5 flex items-start justify-between gap-2 text-[11px]">
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-slate-800 dark:text-slate-100 leading-snug line-clamp-1" title={it.produk}>
                                      {it.produk}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                      <span className="font-bold text-slate-700 dark:text-slate-300">{it.sku}</span>
                                      <span className="px-1.5 py-0.2 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400">
                                        {it.size || 'ALL'}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="font-mono font-extrabold text-xs text-indigo-600 dark:text-indigo-400 shrink-0 bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                    x{it.qty}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>

                          {/* COL 4: STATUS & TANGGAL KEMBALI */}
                          <td className="p-3 space-y-2">
                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                  info.isReturned
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                                    : info.isOverdue
                                    ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700'
                                    : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                                }`}
                              >
                                {info.isReturned ? (
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                ) : info.isOverdue ? (
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                <span>{rec.status || 'Dipinjam'}</span>
                              </span>

                              <span className={`text-[10px] font-semibold ${info.isOverdue ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-slate-500 dark:text-slate-400'}`}>
                                {info.durationLabel}
                              </span>
                            </div>

                            {/* Detail Tanggal Kembali / Target Kembali */}
                            {info.isReturned ? (
                              <div className="p-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                                    <CalendarCheck className="w-3 h-3 shrink-0" />
                                    <span>Tgl Kembali:</span>
                                  </span>
                                  <span className="font-mono text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                    {info.kembaliStr || 'Tercatat'}
                                  </span>
                                </div>
                                {rec.catatanKembali && (
                                  <div className="text-[10px] text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/60 px-2 py-1 rounded border border-emerald-200/60 dark:border-emerald-900/50 leading-snug">
                                    📝 {rec.catatanKembali}
                                  </div>
                                )}
                                {canEditData && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenReturnModal(rec, 'Dikembalikan')}
                                    className="w-full mt-1 py-1 px-2 bg-white dark:bg-slate-800 hover:bg-emerald-100/60 border border-emerald-200 dark:border-slate-700 rounded text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <Edit2 className="w-2.5 h-2.5" />
                                    <span>Ubah Tgl Kembali / Catatan</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {info.estStr && (
                                  <div className={`px-2 py-1 rounded-lg border text-[10px] flex items-center justify-between ${
                                    info.isOverdue
                                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold'
                                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                  }`}>
                                    <span className="flex items-center gap-1">
                                      <CalendarClock className="w-3 h-3 shrink-0" />
                                      <span>Target Kembali:</span>
                                    </span>
                                    <span className="font-mono font-bold">{info.estStr}</span>
                                  </div>
                                )}
                                {rec.catatanKembali && (
                                  <div className="text-[10px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 leading-snug">
                                    📝 {rec.catatanKembali}
                                  </div>
                                )}
                                {canEditData && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenReturnModal(rec, 'Dikembalikan')}
                                    className="w-full py-1.5 px-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                                  >
                                    <CalendarCheck className="w-3.5 h-3.5" />
                                    <span>Catat Tanggal Kembali</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          {/* COL 5: AKSI & DOKUMEN */}
                          <td className="p-3 text-right">
                            <div className="flex flex-col gap-1.5 max-w-[145px] ml-auto">
                              <div className="grid grid-cols-2 gap-1">
                                <button
                                  type="button"
                                  onClick={() => setSelectedRecordForModal(rec)}
                                  className="py-1.5 px-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                  title="Lihat Detail & WhatsApp"
                                >
                                  <Eye className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                  <span>Detail</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePrintSJ(rec)}
                                  className="py-1.5 px-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                  title="Cetak Surat Jalan A4"
                                >
                                  <Printer className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                                  <span>Cetak SJ</span>
                                </button>
                              </div>

                              {canViewWarehousePickingInfo && (
                                <button
                                  type="button"
                                  onClick={() => handleSendWa(rec, 'grup')}
                                  className="w-full py-1.5 px-2 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Share2 className="w-3 h-3 shrink-0" />
                                  <span>WA Picking Grup</span>
                                </button>
                              )}

                              {(canEditData || canDeleteData) && (
                                <div className={`grid ${canEditData && canDeleteData ? 'grid-cols-2' : 'grid-cols-1'} gap-1`}>
                                  {canEditData && (
                                    <button
                                      type="button"
                                      onClick={() => handleStartEdit(rec)}
                                      className="py-1 px-2 bg-white dark:bg-slate-800 hover:bg-amber-50 text-slate-600 hover:text-amber-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                    >
                                      <Edit2 className="w-2.5 h-2.5 shrink-0" />
                                      <span>Edit</span>
                                    </button>
                                  )}
                                  {canDeleteData && (
                                    <button
                                      type="button"
                                      onClick={() => setDeleteConfirmRecord(rec)}
                                      className="py-1 px-2 bg-white dark:bg-slate-800 hover:bg-rose-50 text-rose-600 dark:text-rose-400 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-2.5 h-2.5 shrink-0" />
                                      <span>Hapus</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : historyViewMode === 'split' ? (
              /* ============================================================
               * MODE 3: VERSI PANEL RAPI (MASTER-DETAIL SPLIT VIEW)
               * ============================================================ */
              (() => {
                const activeSplitRec =
                  filteredHistory.find((r) => (r.id || r.noPeminjaman) === selectedSplitRecordId) ||
                  filteredHistory[0];
                const activeInfo = activeSplitRec ? getLoanDurationInfo(activeSplitRec) : null;
                const activeTotalPcs = activeSplitRec
                  ? (activeSplitRec.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0)
                  : 0;

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* Left Master List */}
                    <div className="lg:col-span-5 xl:col-span-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
                      <div className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                          Daftar Dokumen SPS
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">
                          {filteredHistory.length} ditampilkan
                        </span>
                      </div>
                      <div className="max-h-[calc(100vh-290px)] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredHistory.map((rec) => {
                          const key = rec.id || rec.noPeminjaman || '';
                          const isSelected = activeSplitRec && (activeSplitRec.id || activeSplitRec.noPeminjaman) === key;
                          const info = getLoanDurationInfo(rec);
                          const pcs = (rec.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);

                          return (
                            <div
                              key={key}
                              onClick={() => setSelectedSplitRecordId(key)}
                              className={`p-3 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'border-l-4 border-l-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/30'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                                  {rec.namaPeminjam || '-'}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                                    info.isReturned
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                                      : info.isOverdue
                                      ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700'
                                      : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                                  }`}
                                >
                                  {rec.status || 'Dipinjam'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{rec.noPeminjaman}</span>
                                {' · '}
                                <span>{rec.keperluan}</span>
                              </div>
                              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-1 truncate">
                                {rec.items?.[0]?.produk || '-'}
                                {(rec.items?.length || 0) > 1 ? ` +${(rec.items?.length || 1) - 1} SKU lainnya` : ''}
                                <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 ml-1">({pcs} pcs)</span>
                              </div>
                              <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                <span>Pinjam: {info.pinjamStr || '-'}</span>
                                {info.isReturned ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                    ✓ Kembali: {info.kembaliStr || 'Selesai'}
                                  </span>
                                ) : (
                                  <span className={info.isOverdue ? 'text-rose-600 font-bold' : 'text-amber-600'}>
                                    {info.durationLabel}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right Detail Workspace */}
                    {activeSplitRec && activeInfo && (
                      <div className="lg:col-span-7 xl:col-span-8 lg:sticky lg:top-3 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-4 space-y-4 shadow-2xs">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                                {activeSplitRec.namaPeminjam}
                              </h4>
                              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                {activeSplitRec.noPeminjaman}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                                  activeInfo.isReturned
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                                    : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                                }`}
                              >
                                {activeSplitRec.status || 'Dipinjam'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              {[
                                activeSplitRec.keperluan,
                                `Pinjam: ${activeInfo.pinjamStr || '-'}`,
                                activeInfo.kembaliStr ? `Kembali: ${activeInfo.kembaliStr}` : activeInfo.durationLabel,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {canEditData && (
                              <button
                                type="button"
                                onClick={() => handleOpenReturnModal(activeSplitRec, 'Dikembalikan')}
                                className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                              >
                                <CalendarCheck className="w-3.5 h-3.5" />
                                <span>{activeInfo.isReturned ? 'Ubah Tgl Kembali' : 'Catat Tanggal Kembali'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handlePrintSJ(activeSplitRec)}
                              className="py-1.5 px-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5 text-blue-600" />
                              <span>Cetak SJ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedRecordForModal(activeSplitRec)}
                              className="py-1.5 px-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5 text-indigo-600" />
                              <span>WA &amp; Detail</span>
                            </button>
                          </div>
                        </div>

                        {/* Timeline Tanggal Pinjam & Kembali Card */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50/90 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 text-xs">
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-400">Tanggal Pinjam</div>
                            <div className="font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                              📅 {activeInfo.pinjamStr || '-'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-400">Target / Estimasi Kembali</div>
                            <div className="font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                              ⏳ {activeInfo.estStr || 'Tidak ditentukan'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-400">Tanggal Kembali Aktual</div>
                            <div className={`font-mono font-extrabold mt-0.5 ${activeInfo.isReturned ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                              {activeInfo.isReturned ? `✅ ${activeInfo.kembaliStr || 'Sudah Kembali'}` : 'Belum Dikembalikan'}
                            </div>
                          </div>
                          {activeSplitRec.catatanKembali && (
                            <div className="sm:col-span-3 pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200">
                              <span className="font-bold text-slate-500">Catatan Pengembalian: </span>
                              {activeSplitRec.catatanKembali}
                            </div>
                          )}
                        </div>

                        {/* Items Table */}
                        <div className="space-y-1.5">
                          <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                            Rincian Barang Dipinjam ({activeSplitRec.items?.length || 0} SKU &middot; {activeTotalPcs} pcs)
                          </div>
                          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] font-bold uppercase text-slate-500">
                                <tr>
                                  <th className="p-2.5">Produk &amp; SKU</th>
                                  <th className="p-2.5 text-center w-20">Size</th>
                                  <th className="p-2.5 text-center w-20">Qty</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {(activeSplitRec.items || []).map((it, idx) => (
                                  <tr key={idx}>
                                    <td className="p-2.5">
                                      <div className="font-semibold text-slate-900 dark:text-white">{it.produk}</div>
                                      <div className="text-[10px] font-mono text-slate-500">{it.sku}</div>
                                    </td>
                                    <td className="p-2.5 text-center font-mono font-bold">{it.size || 'ALL'}</td>
                                    <td className="p-2.5 text-center font-mono font-extrabold text-indigo-600 dark:text-indigo-400">
                                      {it.qty} pcs
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Bottom Action Footer */}
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {canViewWarehousePickingInfo && (
                              <button
                                type="button"
                                onClick={() => handleSendWa(activeSplitRec, 'grup')}
                                className="py-1.5 px-3 bg-white dark:bg-slate-800 hover:bg-emerald-50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                <span>Kirim WA Grup Gudang</span>
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {canEditData && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(activeSplitRec)}
                                className="py-1.5 px-3 bg-white dark:bg-slate-800 hover:bg-amber-50 text-amber-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>Edit Data</span>
                              </button>
                            )}
                            {canDeleteData && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmRecord(activeSplitRec)}
                                className="py-1.5 px-3 bg-white dark:bg-slate-800 hover:bg-rose-50 text-rose-600 dark:text-rose-400 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              /* ============================================================
               * MODE 2: VERSI KARTU (RESPONSIVE CARD GRID VIEW)
               * ============================================================ */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredHistory.map((rec) => {
                  const info = getLoanDurationInfo(rec);
                  const totalPcs = (rec.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);

                  return (
                    <div
                      key={rec.id || rec.noPeminjaman}
                      className="flex flex-col justify-between bg-slate-50/70 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5 shadow-xs hover:shadow-md transition-shadow"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedRecordForModal(rec)}
                            className="font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            {rec.noPeminjaman}
                          </button>
                          <span
                            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                              info.isReturned
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                                : info.isOverdue
                                ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700'
                                : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                            }`}
                          >
                            {rec.status || 'Dipinjam'}
                          </span>
                        </div>

                        <div>
                          <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <span className="truncate">{rec.namaPeminjam}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {rec.keperluan}
                          </div>
                        </div>

                        {/* Tanggal Pinjam & Kembali Box */}
                        <div className="p-2 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200/80 dark:border-slate-800 text-[11px] space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">📅 Tgl Pinjam:</span>
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{info.pinjamStr || '-'}</span>
                          </div>
                          {info.estStr && !info.isReturned && (
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500">⏳ Target Kembali:</span>
                              <span className={`font-mono font-bold ${info.isOverdue ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                                {info.estStr}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">✅ Tgl Kembali:</span>
                            {info.isReturned ? (
                              <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                                {info.kembaliStr || 'Sudah Kembali'}
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                Belum ({info.durationLabel})
                              </span>
                            )}
                          </div>
                          {rec.catatanKembali && (
                            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-600 dark:text-slate-300">
                              📝 {rec.catatanKembali}
                            </div>
                          )}
                        </div>

                        {/* Barang Dipinjam */}
                        <div className="p-2.5 bg-white dark:bg-[#131d31] border border-slate-200/80 dark:border-slate-800 rounded-lg space-y-1 text-xs">
                          <div className="text-[10px] font-bold text-slate-400 uppercase flex items-center justify-between">
                            <span>Barang Dipinjam ({rec.items.length} SKU)</span>
                            <span className="font-mono text-indigo-600 dark:text-indigo-400">{totalPcs} Pcs</span>
                          </div>
                          {rec.items.map((it, i) => (
                            <div key={i} className="flex items-center justify-between text-slate-700 dark:text-slate-300 text-[11px] gap-2">
                              <span className="line-clamp-1">
                                &bull; {it.produk} ({it.size})
                              </span>
                              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 shrink-0">{it.qty} Pcs</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Card Actions */}
                      <div className="space-y-1.5 pt-2">
                        {canEditData && (
                          <button
                            type="button"
                            onClick={() => handleOpenReturnModal(rec, 'Dikembalikan')}
                            className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                              info.isReturned
                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs'
                            }`}
                          >
                            <CalendarCheck className="w-3.5 h-3.5" />
                            <span>{info.isReturned ? 'Ubah Tgl Kembali / Catatan' : 'Catat Tanggal Kembali'}</span>
                          </button>
                        )}

                        <div className={`grid ${canViewWarehousePickingInfo ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5`}>
                          <button
                            type="button"
                            onClick={() => setSelectedRecordForModal(rec)}
                            className="py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          >
                            <FileText className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                            <span>Detail</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintSJ(rec)}
                            className="py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          >
                            <Printer className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                            <span>Cetak SJ</span>
                          </button>
                          {canViewWarehousePickingInfo && (
                            <button
                              type="button"
                              onClick={() => handleSendWa(rec, 'grup')}
                              className="py-1.5 bg-white dark:bg-slate-800 hover:bg-emerald-50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>Kirim WA</span>
                            </button>
                          )}
                        </div>

                        {(canEditData || canDeleteData) && (
                          <div className={`grid ${canEditData && canDeleteData ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
                            {canEditData && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(rec)}
                                className="py-1.5 bg-white dark:bg-slate-800 hover:bg-amber-50 text-slate-600 hover:text-amber-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            )}
                            {canDeleteData && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmRecord(rec)}
                                className="py-1.5 bg-white dark:bg-slate-800 hover:bg-rose-50 text-rose-600 dark:text-rose-400 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL PREVIEW SURAT JALAN & WHATSAPP FONNTE */}
      {selectedRecordForModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#09090b] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            {/* Header */}
            <div className="p-2 sm:p-3 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/80 dark:bg-[#0b1324]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900/50 flex items-center justify-center">
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    Surat Peminjaman Sementara ({selectedRecordForModal.noPeminjaman})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    PIC: {selectedRecordForModal.namaPeminjam} &bull; {selectedRecordForModal.tglPinjam}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecordForModal(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            {(() => {
              const modalFonnteConfig = getFonnteConfig();
              return (
            <div className="p-5 overflow-y-auto flex-1 space-y-2 text-xs">
              {/* Document Summary Card */}
              <div className="p-4 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 font-mono">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 font-sans">No Invoice:</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400">{selectedRecordForModal.noPeminjaman}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 font-sans">PIC Peminjam:</span>
                  <span className="text-slate-900 dark:text-slate-100 font-sans font-bold">{selectedRecordForModal.namaPeminjam}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 font-sans">No. WhatsApp PIC:</span>
                  <div className="flex items-center gap-1.5 font-sans">
                    <input
                      type="tel"
                      value={modalWaPeminjam}
                      onChange={(e) => {
                        const val = e.target.value;
                        setModalWaPeminjam(val);
                        selectedRecordForModal.noWaPeminjam = val;
                        selectedRecordForModal.no_wa_peminjam = val;
                      }}
                      placeholder="0812... / 628..."
                      className="px-2.5 py-1 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-blue-600 dark:text-blue-400 w-36 outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 font-sans">Keperluan:</span>
                  <span className="text-slate-800 dark:text-slate-200 font-sans">{selectedRecordForModal.keperluan}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 font-sans">Tanggal Pinjam:</span>
                  <span className="text-slate-800 dark:text-slate-200">{selectedRecordForModal.tglPinjam || '-'}</span>
                </div>
                {selectedRecordForModal.estimasiKembali && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 dark:text-slate-400 font-sans">Target Kembali:</span>
                    <span className="text-slate-800 dark:text-slate-200">{selectedRecordForModal.estimasiKembali}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 font-sans">Status &amp; Tgl Kembali:</span>
                  <div className="flex items-center gap-2 font-sans">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      selectedRecordForModal.status === 'Dikembalikan'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}>
                      {selectedRecordForModal.status || 'Dipinjam'}
                    </span>
                    {(selectedRecordForModal.tglKembali || selectedRecordForModal.tanggal_kembali) && (
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ({selectedRecordForModal.tglKembali || selectedRecordForModal.tanggal_kembali})
                      </span>
                    )}
                    {canEditData && (
                      <button
                        type="button"
                        onClick={() => handleOpenReturnModal(selectedRecordForModal, 'Dikembalikan')}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {selectedRecordForModal.status === 'Dikembalikan' ? 'Ubah Tgl Kembali' : '+ Catat Kembali'}
                      </button>
                    )}
                  </div>
                </div>
                {selectedRecordForModal.catatanKembali && (
                  <div className="flex justify-between items-start gap-3 pt-1 border-t border-slate-200 dark:border-slate-800 font-sans">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Catatan Kembali:</span>
                    <span className="text-slate-800 dark:text-slate-200 text-right">{selectedRecordForModal.catatanKembali}</span>
                  </div>
                )}
              </div>

              {/* Items Table */}
              <div className="space-y-1.5">
                <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">
                  Daftar Barang ({selectedRecordForModal.items.length} Item):
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100/80 dark:bg-[#0b1324] text-slate-500 dark:text-slate-400 text-[10px] font-bold uppercase">
                      <tr>
                        <th className="p-2.5">Produk</th>
                        <th className="p-2.5 text-center">Size</th>
                        <th className="p-2.5 text-center">Qty</th>
                        {canViewWarehousePickingInfo && <th className="p-2.5">Lokasi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
                      {selectedRecordForModal.items.map((it, idx) => {
                        const cleanSku = (it.sku || '').toUpperCase().trim();
                        const locs = getProductLocations(cleanSku, it.lokasi);
                        const isLoaded = cleanSku in realtimeSkuStocks;
                        const emptyRacks = getRecordedEmptyLocations(cleanSku);

                        return (
                          <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-[#131d31]/30">
                            <td className="p-2.5 font-sans font-semibold text-slate-900 dark:text-slate-100">{it.produk}</td>
                            <td className="p-2.5 text-center text-slate-500 dark:text-slate-400">{it.size}</td>
                            <td className="p-2.5 text-center font-bold text-blue-600 dark:text-blue-400">{it.qty}</td>
                            {canViewWarehousePickingInfo && (
                              <td className="p-2.5 text-slate-400">
                                <div className="flex flex-wrap items-center gap-1">
                                  {locs.length > 0 ? (
                                    locs.map((l, lIdx) => (
                                      <span
                                        key={lIdx}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 font-mono font-bold text-[10px] border border-blue-500/30"
                                        title={`Rak ${l.lokasi}: Sisa stok ${l.qty} pcs`}
                                      >
                                        <MapPin className="w-2.5 h-2.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                        <span>{l.lokasi}</span>
                                        <span className="text-[9px] font-bold bg-blue-600/20 px-1 rounded text-blue-900 dark:text-blue-100">
                                          {l.qty}
                                        </span>
                                      </span>
                                    ))
                                  ) : isLoaded ? (
                                    <span
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-bold text-[9px] border border-rose-500/30"
                                      title={emptyRacks.length > 0 ? `Rak tercatat: ${emptyRacks.join(', ')}` : 'Stok gudang kosong'}
                                    >
                                      <span>KOSONG (0)</span>
                                      {emptyRacks.length > 0 && <span className="text-[8px] text-rose-500/80 font-mono">({emptyRacks.join(',')})</span>}
                                    </span>
                                  ) : it.lokasi && it.lokasi !== '-' && !it.lokasi.includes('KOSONG') ? (
                                    <span className="font-mono font-bold text-[10px] text-amber-600 dark:text-amber-400">{it.lokasi}</span>
                                  ) : it.lokasi && it.lokasi.includes('KOSONG') ? (
                                    <span className="font-mono font-bold text-[10px] text-rose-600 dark:text-rose-400">{it.lokasi}</span>
                                  ) : (
                                    <span className="text-[10px] text-slate-400 italic">-</span>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* WhatsApp Notification Center */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Notifikasi WhatsApp (Fonnte):</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Token: {modalFonnteConfig.token ? 'Aktif' : 'Belum diatur'}
                  </span>
                </div>

                <div className={`grid grid-cols-1 ${canViewWarehousePickingInfo ? 'sm:grid-cols-2' : ''} gap-3`}>
                  {/* Card 1: Grup Gudang (Picking List) - Hanya untuk Admin & Picker */}
                  {canViewWarehousePickingInfo && (
                    <div className="p-3.5 bg-slate-50/70 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                          📦 1. Picking List ke Grup Gudang
                        </span>
                        {copiedWaType === 'grup' && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">Terkirim!</span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Target Grup: <code className="text-blue-600 dark:text-blue-400 font-mono">{modalFonnteConfig.groupTarget || '(Belum diset di Pengaturan)'}</code>
                      </p>
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={isSendingWaType === 'grup'}
                          onClick={() => handleSendWa(selectedRecordForModal, 'grup')}
                          className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer shadow-xs"
                        >
                          {isSendingWaType === 'grup' ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>Kirim Fonnte</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const text = generateWaMessage(selectedRecordForModal, 'grup');
                            navigator.clipboard.writeText(text);
                            onShowToast('Teks pesan grup berhasil disalin!', 'success');
                          }}
                          title="Salin Teks Pesan"
                          className="p-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Card 2: Personal Peminjam */}
                  <div className="p-3.5 bg-slate-50/70 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                        📱 2. Notif Diterima ke Ka {selectedRecordForModal.namaPeminjam}
                      </span>
                      {copiedWaType === 'personal' && (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">Terkirim!</span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      No WA: <code className="text-blue-600 dark:text-blue-400 font-mono">{modalWaPeminjam || selectedRecordForModal.noWaPeminjam || '(Belum diisi)'}</code>
                    </p>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={isSendingWaType === 'personal'}
                        onClick={() => handleSendWa(selectedRecordForModal, 'personal', modalWaPeminjam)}
                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer shadow-xs"
                      >
                        {isSendingWaType === 'personal' ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Kirim Fonnte</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = modalWaPeminjam || selectedRecordForModal.noWaPeminjam;
                          const text = generateWaMessage(selectedRecordForModal, 'personal', target);
                          if (target) {
                            window.open(getWhatsAppWebUrl(target, text), '_blank');
                          } else {
                            onShowToast('Isi nomor WA terlebih dahulu', 'warning');
                          }
                        }}
                        title="Buka via WhatsApp Web"
                        className="p-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 rounded-xl text-xs transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const text = generateWaMessage(selectedRecordForModal, 'personal');
                          navigator.clipboard.writeText(text);
                          onShowToast('Teks notifikasi personal berhasil disalin!', 'success');
                        }}
                        title="Salin Teks Pesan"
                        className="p-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
              );
            })()}

            {/* Footer Buttons */}
            <div className="p-4 bg-slate-50/80 dark:bg-[#0b1324] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {canEditData && (
                  <button
                    type="button"
                    onClick={() => {
                      const rec = selectedRecordForModal;
                      setSelectedRecordForModal(null);
                      handleStartEdit(rec);
                    }}
                    className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
                {canDeleteData && (
                  <button
                    type="button"
                    onClick={() => {
                      const rec = selectedRecordForModal;
                      setDeleteConfirmRecord(rec);
                    }}
                    className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedRecordForModal(null)}
                  className="px-2 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintSJ(selectedRecordForModal)}
                  className="px-2 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-xs text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Surat Jalan (PDF)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDIT PEMINJAMAN */}
      {editingRecord && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#09090b] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            {/* Header */}
            <div className="p-2 sm:p-3 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/80 dark:bg-[#0b1324]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <span>Edit Riwayat Peminjaman</span>
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50 font-bold">
                      {editingRecord.noPeminjaman}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Perbarui informasi peminjam, keperluan, tanggal, status, atau daftar item barang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Fields */}
            <div className="p-2 sm:p-3 overflow-y-auto flex-1 space-y-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                {/* Nama Peminjam */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Peminjam (PIC) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editingRecord.namaPeminjam || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, namaPeminjam: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                    placeholder="Contoh: Budi, Siti, dll."
                  />
                </div>

                {/* No WA Peminjam */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    No. WhatsApp PIC
                  </label>
                  <input
                    type="tel"
                    value={editingRecord.noWaPeminjam || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingRecord({ ...editingRecord, noWaPeminjam: val, no_wa_peminjam: val });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                    placeholder="0812... / 628..."
                  />
                </div>

                {/* Keperluan */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Keperluan
                  </label>
                  <input
                    type="text"
                    value={editingRecord.keperluan || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, keperluan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                    placeholder="Contoh: Photoshoot, Live TikTok, Display"
                  />
                </div>

                {/* Tanggal Pinjam & Status */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal Pinjam
                    </label>
                    <input
                      type="date"
                      value={editingRecord.tglPinjam || ''}
                      onChange={(e) => setEditingRecord({ ...editingRecord, tglPinjam: e.target.value })}
                      className="w-full px-2.5 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Status
                    </label>
                    <select
                      value={editingRecord.status || 'Dipinjam'}
                      onChange={(e) => {
                        const nextSt = e.target.value;
                        const defaultRetDate =
                          nextSt === 'Dikembalikan' && !editingRecord.tglKembali && !editingRecord.tanggal_kembali
                            ? new Date().toISOString().slice(0, 10)
                            : editingRecord.tglKembali || editingRecord.tanggal_kembali;
                        setEditingRecord({
                          ...editingRecord,
                          status: nextSt,
                          tglKembali: defaultRetDate,
                          tanggal_kembali: defaultRetDate,
                        });
                      }}
                      className="w-full px-2 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                    >
                      <option value="Dipinjam">Dipinjam</option>
                      <option value="Dikembalikan">Dikembalikan</option>
                    </select>
                  </div>
                </div>

                {/* Target Kembali & Tanggal Kembali Aktual */}
                <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Target / Rencana Kembali
                    </label>
                    <input
                      type="date"
                      value={editingRecord.estimasiKembali || ''}
                      onChange={(e) => setEditingRecord({ ...editingRecord, estimasiKembali: e.target.value })}
                      className="w-full px-2.5 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                      Tanggal Kembali Aktual
                    </label>
                    <input
                      type="date"
                      value={editingRecord.tglKembali || editingRecord.tanggal_kembali || ''}
                      onChange={(e) =>
                        setEditingRecord({
                          ...editingRecord,
                          tglKembali: e.target.value,
                          tanggal_kembali: e.target.value,
                        })
                      }
                      className="w-full px-2.5 py-2 bg-slate-50 dark:bg-[#0b1324] border border-emerald-300 dark:border-emerald-800/80 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all"
                    />
                  </div>
                </div>

                {/* Catatan Pengembalian */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Pengembalian / Keterangan Barang
                  </label>
                  <input
                    type="text"
                    value={editingRecord.catatanKembali || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, catatanKembali: e.target.value })}
                    placeholder="Contoh: Dikembalikan lengkap ke Studio / diterima oleh Admin..."
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                  />
                </div>
              </div>

              {/* Items Section */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                    Daftar Barang ({editingRecord.items?.length || 0} Item)
                  </span>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowEditProductDropdown(!showEditProductDropdown)}
                      className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-900/50 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Barang</span>
                    </button>

                    {showEditProductDropdown && (
                      <div className="absolute right-0 top-9 w-[min(calc(100vw-2.5rem),20rem)] bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-20 p-2.5 space-y-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            autoFocus
                            value={editProductSearch}
                            onChange={(e) => setEditProductSearch(e.target.value)}
                            placeholder="Cari produk dari katalog..."
                            className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700 rounded-lg text-xs outline-none focus:ring-1 focus:ring-blue-500 text-slate-900 dark:text-white"
                          />
                        </div>

                        <div className="max-h-48 overflow-y-auto space-y-1 divide-y divide-slate-100 dark:divide-slate-800">
                          {editCatalogSuggestions.length > 0 ? (
                            editCatalogSuggestions.map((prod: any, pIdx: number) => (
                              <button
                                key={pIdx}
                                type="button"
                                onClick={() => handleAddItemInEdit(prod)}
                                className="w-full text-left p-1.5 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg flex items-center justify-between gap-1 transition-colors cursor-pointer"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                                    {prod.nama_produk || prod.nama}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    {prod.sku} &bull; Size {prod.size || '-'}
                                  </div>
                                </div>
                                <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              </button>
                            ))
                          ) : editProductSearch.trim().length >= 2 ? (
                            <div className="p-2 text-center text-[11px] text-slate-400">
                              SKU tidak terdaftar.
                              <button
                                type="button"
                                onClick={() => handleAddItemInEdit({ nama_produk: editProductSearch, sku: '', size: 'ALL', lokasi: 'BLOK F' } as any)}
                                className="mt-1 block mx-auto text-blue-600 dark:text-blue-400 font-bold hover:underline cursor-pointer"
                              >
                                + Tambahkan &quot;{editProductSearch}&quot; secara manual
                              </button>
                            </div>
                          ) : (
                            <div className="p-2 text-center text-[11px] text-slate-400">
                              Ketik minimal 2 huruf untuk mencari
                              <button
                                type="button"
                                onClick={() => handleAddItemInEdit()}
                                className="mt-1 block mx-auto text-blue-600 dark:text-blue-400 font-bold hover:underline cursor-pointer"
                              >
                                + Tambah Baris Kosong
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Items Table */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100/80 dark:bg-[#0b1324] text-slate-500 dark:text-slate-400 text-[10px] font-bold uppercase">
                      <tr>
                        <th className="p-2.5">Produk / SKU</th>
                        <th className="p-2.5 w-20 text-center">Size</th>
                        <th className="p-2.5 w-20 text-center">Qty</th>
                        <th className="p-2.5 w-10 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {editingRecord.items?.map((it, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-[#131d31]/30">
                          <td className="p-2">
                            <input
                              type="text"
                              value={it.produk || ''}
                              onChange={(e) => handleUpdateItemInEdit(idx, 'produk', e.target.value)}
                              placeholder="Nama Produk"
                              className="w-full px-2 py-1 bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 rounded font-semibold text-slate-900 dark:text-white outline-none"
                            />
                            <input
                              type="text"
                              value={it.sku || ''}
                              onChange={(e) => handleUpdateItemInEdit(idx, 'sku', e.target.value)}
                              placeholder="SKU"
                              className="w-full px-2 py-0.5 bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 rounded text-[10px] font-mono text-slate-400 outline-none"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={it.size || ''}
                              onChange={(e) => handleUpdateItemInEdit(idx, 'size', e.target.value)}
                              className="w-full px-1.5 py-1 text-center bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded font-mono font-bold text-slate-700 dark:text-slate-300 outline-none focus:border-blue-500"
                            />
                          </td>
                          <td className="p-2">
                            <NumberInput
                              min={1}
                              value={it.qty || 1}
                              selectOnFocus
                              onValueChange={(val) => handleUpdateItemInEdit(idx, 'qty', Math.max(1, val))}
                              className="w-full px-1.5 py-1 text-center bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 rounded font-mono font-bold text-blue-600 dark:text-blue-400 outline-none focus:border-blue-500"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteItemInEdit(idx)}
                              title="Hapus baris barang"
                              className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50/80 dark:bg-[#0b1324] border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setEditingRecord(null)}
                className="px-2 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={handleSaveEdit}
                className="px-2 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-xs text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSavingEdit ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Simpan Perubahan</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS PEMINJAMAN */}
      {deleteConfirmRecord && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#09090b] border border-rose-500/30 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden p-5 space-y-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Hapus Riwayat Peminjaman?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  {deleteConfirmRecord.noPeminjaman}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Apakah Anda yakin ingin menghapus data peminjaman atas nama{' '}
              <strong className="text-slate-900 dark:text-white font-bold">{deleteConfirmRecord.namaPeminjam}</strong>{' '}
              ({deleteConfirmRecord.items?.length || 0} barang)?
              <br />
              <span className="text-rose-500 font-semibold mt-1 block">
                Tindakan ini permanen dan data akan dihapus dari Supabase.
              </span>
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteConfirmRecord(null)}
                className="px-2 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => handleDeleteRecord(deleteConfirmRecord)}
                className="px-2 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-xs text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Permanen</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CATAT TANGGAL KEMBALI & CATATAN PENGEMBALIAN */}
      {returnModalRecord && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveReturnModal}
            className="bg-white dark:bg-[#09090b] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden my-auto"
          >
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#0b1324]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <CalendarCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    Catat Pengembalian &amp; Tanggal Kembali
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {returnModalRecord.noPeminjaman} &bull; {returnModalRecord.namaPeminjam}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReturnModalRecord(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              {/* Summary Info */}
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Tanggal Pinjam</div>
                  <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {returnModalRecord.tglPinjam || '-'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Total Barang</div>
                  <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {returnModalRecord.items?.length || 0} SKU ({(returnModalRecord.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0)} Pcs)
                  </div>
                </div>
              </div>

              {/* Status Selector */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Status Peminjaman
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReturnStatusInput('Dikembalikan')}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      returnStatusInput === 'Dikembalikan'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Sudah Dikembalikan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnStatusInput('Dipinjam')}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      returnStatusInput === 'Dipinjam'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Masih Dipinjam</span>
                  </button>
                </div>
              </div>

              {returnStatusInput === 'Dikembalikan' ? (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      Tanggal Kembali Aktual <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setReturnDateInput(new Date().toISOString().slice(0, 10))}
                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Set Hari Ini
                    </button>
                  </div>
                  <input
                    type="date"
                    required
                    value={returnDateInput}
                    onChange={(e) => setReturnDateInput(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0b1324] border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Target / Rencana Tanggal Kembali
                  </label>
                  <input
                    type="date"
                    value={returnEstDateInput}
                    onChange={(e) => setReturnEstDateInput(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Pengembalian / Kondisi Barang (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={returnNoteInput}
                  onChange={(e) => setReturnNoteInput(e.target.value)}
                  placeholder="Contoh: Semua barang kembali lengkap ke rak Studio / diterima oleh Admin..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0b1324] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 resize-none"
                />
              </div>
            </div>

            <div className="p-3.5 bg-slate-50/80 dark:bg-[#0b1324] border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                disabled={isSavingReturn}
                onClick={() => setReturnModalRecord(null)}
                className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingReturn}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-xs text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSavingReturn ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Simpan Tanggal &amp; Status</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Modal: Existing Unsubmitted Cart vs Incoming Display LIVE / Studio Borrow */}
      {pendingBorrowImport && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPendingBorrowImport(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Daftar Pinjam Sebelumnya Belum Dikirim
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Pilih cara memasukkan {pendingBorrowImport.displayItems.length} barang untuk{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {pendingBorrowImport.formattedKeperluan}
                    </strong>
                    .
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingBorrowImport(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                aria-label="Tutup konfirmasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Draft saat ini:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                    {keperluan.trim() || 'Belum diisi'} (
                    {items.filter((it) => it.sku?.trim() || it.produk?.trim()).length} barang)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Masuk baru:</span>
                  <span className="font-bold text-indigo-700 dark:text-indigo-300 truncate">
                    {pendingBorrowImport.formattedKeperluan} ({pendingBorrowImport.displayItems.length} barang)
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Memilih <strong>Ganti Daftar Pinjam</strong> akan mengosongkan daftar lama terlebih dahulu supaya qty
                tidak menumpuk menjadi 2 pcs, dan langsung memperbarui keterangan keperluan.
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b1324] flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingBorrowImport(null)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = pendingBorrowImport;
                  setPendingBorrowImport(null);
                  applyDisplayItemsToCart(p.displayItems, p.targetStudioLabel, 'merge_no_double');
                }}
                className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Gabungkan (Tanpa Gandakan SKU)
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = pendingBorrowImport;
                  setPendingBorrowImport(null);
                  applyDisplayItemsToCart(p.displayItems, p.targetStudioLabel, 'replace');
                }}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Ganti Daftar Pinjam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
