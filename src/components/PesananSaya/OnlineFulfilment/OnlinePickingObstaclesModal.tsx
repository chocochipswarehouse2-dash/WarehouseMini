import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  X,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  CheckCircle2,
  Send,
  RotateCcw,
  PauseCircle,
  PackageX,
  Layers,
  MapPin,
  Clock,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { ProductItem } from '../../../types';
import { lookupProductBySku, buildProductLookupMap } from '../../../utils/productLookup';
import {
  OverPickAlertEntry,
  WrongSkuAlertEntry,
  SkuObstacleDiagnosis,
  ObstacleRootCause,
  PickingObstacleKind,
  PickingObstacleResolutionEntry,
  PickingObstacleResolutionsMap,
  buildPickingObstacleKey,
  isPickingObstacleResolved,
  getCachedPickingObstacleResolutionsMap,
  fetchPickingObstacleResolutionsMap,
  resolvePickingObstacleSupabase,
  unresolvePickingObstacleSupabase,
  diagnosePickingObstaclesForSkus,
  sendShortageToBlokFPickingSupabase,
  sendShortageToWarehousePickingSupabase,
  generatePickingObstaclesWaReport,
} from '../../../services/pickingZoneAndAuditService';

export interface NormalizedShortPickAlert {
  sku: string;
  nama_produk: string;
  size?: string;
  shortQty: number;
  batchNoSj: string;
  invoicePicking?: string;
  /** Lokasi awal tugas picking tempat barang gagal ditemukan (Lokasi 1) */
  initialLokasi?: string;
  orderNo: string;
  orderSeqNo?: number;
  recipientName?: string;
  orderId?: string;
}

interface OnlinePickingObstaclesModalProps {
  marketplaceLabel: string;
  shortPickAlerts: NormalizedShortPickAlert[];
  overPickAlerts: OverPickAlertEntry[];
  wrongSkuAlerts: WrongSkuAlertEntry[];
  storePriority: string[];
  productCatalog: ProductItem[];
  blokFWaGroupTarget?: string;
  actorName?: string;
  obstacleResolutions?: PickingObstacleResolutionsMap;
  onResolutionsChange?: (nextMap: PickingObstacleResolutionsMap) => void;
  onClose: () => void;
  onMoveOrdersToPending?: (orderNos: string[], suggestedReason: string) => void;
  onAfterPickingAction?: () => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

type ObstacleTab = 'short' | 'over' | 'wrong' | 'resolved';

interface GroupedShortSku {
  key: string;
  resolutionKey: string;
  sku: string;
  nama_produk: string;
  size: string;
  batchNoSj: string;
  invoicePicking?: string;
  failedLocations: string[];
  totalShortQty: number;
  affectedOrders: Array<{
    orderNo: string;
    orderSeqNo?: number;
    recipientName?: string;
    shortQty: number;
  }>;
}

interface ResolvedObstacleViewItem {
  resolutionKey: string;
  kind: PickingObstacleKind;
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  batchNoSj: string;
  invoicePicking?: string;
  summaryLabel: string;
  affectedOrdersText?: string;
  resolution: PickingObstacleResolutionEntry;
}

const ROOT_CAUSE_BADGE: Record<ObstacleRootCause, string> = {
  TERSEDIA_DI_LOKASI_LAIN:
    'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
  SELISIH_PESANAN:
    'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  SELISIH_STOK:
    'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700',
  STOK_DI_BLOK_F:
    'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700',
  HANYA_DI_STORE:
    'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700',
  STOK_HABIS_TOTAL:
    'bg-rose-100 text-rose-800 border-rose-400 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-700',
};

const RESOLVE_PRESETS: Record<PickingObstacleKind, string[]> = {
  short: [
    'Sudah tarik stok dari Store',
    'Sudah diambil fisik / susulan',
    'Pesanan diubah / batal customer',
    'Sudah masuk Pending / konfirmasi CS',
  ],
  over: [
    'Barang sudah #IN kembali ke rak',
    'Sudah dikroscek admin & sesuai',
  ],
  wrong: [
    'Barang salah sudah #IN kembali ke rak',
    'Sudah ditukar ke SKU pesanan yang benar',
  ],
};

function formatResolvedAtId(iso?: string): string {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

const PAGE_CHUNK_SIZE = 25;

function buildResolutionsSignature(map?: PickingObstacleResolutionsMap | null): string {
  if (!map) return '';
  const keys = Object.keys(map).sort();
  if (keys.length === 0) return '';
  return keys
    .map((k) => {
      const e = map[k];
      return `${k}:${e?.qtySnapshot || 0}:${e?.resolvedAt || ''}:${e?.note || ''}`;
    })
    .join('|');
}

const OnlinePickingObstaclesModalInner: React.FC<OnlinePickingObstaclesModalProps> = ({
  marketplaceLabel,
  shortPickAlerts,
  overPickAlerts,
  wrongSkuAlerts,
  storePriority,
  productCatalog,
  blokFWaGroupTarget,
  actorName = 'Admin',
  obstacleResolutions,
  onResolutionsChange,
  onClose,
  onMoveOrdersToPending,
  onAfterPickingAction,
  onShowToast,
}) => {
  const [resolutionsMap, setResolutionsMap] = useState<PickingObstacleResolutionsMap>(
    () => obstacleResolutions || getCachedPickingObstacleResolutionsMap()
  );
  const [diagMap, setDiagMap] = useState<Map<string, SkuObstacleDiagnosis>>(new Map());
  const [loadingDiag, setLoadingDiag] = useState<boolean>(false);
  const [lastResyncIso, setLastResyncIso] = useState<string | null>(null);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_CHUNK_SIZE);

  // Inline Resolve form state
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState<string>('');
  const [savingResolveKey, setSavingResolveKey] = useState<string | null>(null);

  // Refs untuk mencegah infinite useEffect loop akibat prop array/callback inline atau timer 1-detik parent
  const productCatalogRef = useRef(productCatalog);
  productCatalogRef.current = productCatalog;
  const storePriorityRef = useRef(storePriority);
  storePriorityRef.current = storePriority;
  const onResolutionsChangeRef = useRef(onResolutionsChange);
  onResolutionsChangeRef.current = onResolutionsChange;
  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;
  const resolutionsMapRef = useRef(resolutionsMap);
  resolutionsMapRef.current = resolutionsMap;

  const isMountedRef = useRef(true);
  const diagRequestIdRef = useRef(0);
  const lastAutoDiagSigRef = useRef('');
  const lastManualResyncAtRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Sinkronkan hanya saat isi obstacleResolutions dari parent benar-benar berbeda (anti re-render loop)
  const incomingResolutionsSig = useMemo(
    () => buildResolutionsSignature(obstacleResolutions),
    [obstacleResolutions]
  );

  useEffect(() => {
    if (!obstacleResolutions) return;
    if (incomingResolutionsSig === buildResolutionsSignature(resolutionsMapRef.current)) return;
    resolutionsMapRef.current = obstacleResolutions;
    setResolutionsMap(obstacleResolutions);
  }, [incomingResolutionsSig, obstacleResolutions]);

  // Tarik versi terbaru dari server STRICTLY 1x saat modal mount agar sinkron lintas admin (0 loop!)
  useEffect(() => {
    let active = true;
    fetchPickingObstacleResolutionsMap(false)
      .then((latest) => {
        if (!active) return;
        const nextSig = buildResolutionsSignature(latest);
        const curSig = buildResolutionsSignature(resolutionsMapRef.current);
        if (nextSig !== curSig) {
          resolutionsMapRef.current = latest;
          setResolutionsMap(latest);
          onResolutionsChangeRef.current?.(latest);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Pre-index Master Produk O(1) (WeakMap-cached) agar render kartu 100% instan
  const catalogMap = useMemo(() => buildProductLookupMap(productCatalog), [productCatalog]);

  const allGroupedShort = useMemo<GroupedShortSku[]>(() => {
    const map = new Map<string, GroupedShortSku>();
    for (const al of shortPickAlerts) {
      const sku = String(al.sku || '').trim().toUpperCase();
      const batch = String(al.batchNoSj || '').trim().toUpperCase();
      if (!sku) continue;
      const master = lookupProductBySku(sku, catalogMap, al.nama_produk, al.size);
      const resolvedName = master.nama_produk || al.nama_produk || sku;
      const resolvedSize = master.size || al.size || '-';
      const key = `${batch}::${sku}`;
      const resolutionKey = buildPickingObstacleKey('short', batch, sku);
      const rawLok = String(al.initialLokasi || '').trim().toUpperCase();
      const validLok = rawLok && rawLok !== '-' && rawLok !== '--' && !rawLok.includes('KOSONG') ? rawLok : '';
      const prev = map.get(key);
      if (prev) {
        prev.totalShortQty += Math.max(1, Number(al.shortQty) || 1);
        if (validLok && !prev.failedLocations.includes(validLok)) {
          prev.failedLocations.push(validLok);
        }
        prev.affectedOrders.push({
          orderNo: al.orderNo,
          orderSeqNo: al.orderSeqNo,
          recipientName: al.recipientName,
          shortQty: Math.max(1, Number(al.shortQty) || 1),
        });
      } else {
        map.set(key, {
          key,
          resolutionKey,
          sku,
          nama_produk: resolvedName,
          size: resolvedSize,
          batchNoSj: batch,
          invoicePicking: al.invoicePicking,
          failedLocations: validLok ? [validLok] : [],
          totalShortQty: Math.max(1, Number(al.shortQty) || 1),
          affectedOrders: [
            {
              orderNo: al.orderNo,
              orderSeqNo: al.orderSeqNo,
              recipientName: al.recipientName,
              shortQty: Math.max(1, Number(al.shortQty) || 1),
            },
          ],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalShortQty - a.totalShortQty);
  }, [shortPickAlerts, catalogMap]);

  const { activeGroupedShort, activeOverAlerts, activeWrongAlerts, resolvedItems } = useMemo(() => {
    const actShort: GroupedShortSku[] = [];
    const actOver: OverPickAlertEntry[] = [];
    const actWrong: WrongSkuAlertEntry[] = [];
    const resList: ResolvedObstacleViewItem[] = [];

    for (const g of allGroupedShort) {
      if (isPickingObstacleResolved(resolutionsMap, g.resolutionKey, g.totalShortQty)) {
        const res = resolutionsMap[g.resolutionKey];
        resList.push({
          resolutionKey: g.resolutionKey,
          kind: 'short',
          sku: g.sku,
          nama_produk: g.nama_produk,
          size: g.size,
          qty: g.totalShortQty,
          batchNoSj: g.batchNoSj,
          invoicePicking: g.invoicePicking,
          summaryLabel: `Kurang ${g.totalShortQty} pcs`,
          affectedOrdersText: g.affectedOrders
            .map((o) => `${o.orderSeqNo ? `#${o.orderSeqNo} ` : ''}${o.orderNo}${o.recipientName ? ` (${o.recipientName})` : ''} ×${o.shortQty}`)
            .join(', '),
          resolution: res,
        });
      } else {
        actShort.push(g);
      }
    }

    for (const ov of overPickAlerts) {
      const rKey = buildPickingObstacleKey('over', ov.invoicePicking || ov.batchNoSj, ov.sku);
      if (isPickingObstacleResolved(resolutionsMap, rKey, ov.overQty)) {
        const res = resolutionsMap[rKey];
        const m = lookupProductBySku(ov.sku, catalogMap, ov.nama_produk);
        resList.push({
          resolutionKey: rKey,
          kind: 'over',
          sku: ov.sku,
          nama_produk: m.nama_produk || ov.nama_produk || ov.sku,
          size: m.size && m.size !== '-' ? m.size : '-',
          qty: ov.overQty,
          batchNoSj: ov.batchNoSj,
          invoicePicking: ov.invoicePicking,
          summaryLabel: `Lebih +${ov.overQty} pcs (Target ${ov.reqQty} · Scan ${ov.actualOutQty})`,
          resolution: res,
        });
      } else {
        actOver.push(ov);
      }
    }

    for (const wr of wrongSkuAlerts) {
      const rKey = buildPickingObstacleKey('wrong', wr.invoicePicking || wr.batchNoSj, wr.sku);
      if (isPickingObstacleResolved(resolutionsMap, rKey, wr.qty)) {
        const res = resolutionsMap[rKey];
        const m = lookupProductBySku(wr.sku, catalogMap);
        resList.push({
          resolutionKey: rKey,
          kind: 'wrong',
          sku: wr.sku,
          nama_produk: m.found ? m.nama_produk : wr.sku,
          size: m.size && m.size !== '-' ? m.size : '-',
          qty: wr.qty,
          batchNoSj: wr.batchNoSj,
          invoicePicking: wr.invoicePicking,
          summaryLabel: `Salah Ambil ×${wr.qty} pcs · Rak ${wr.lokasi}`,
          resolution: res,
        });
      } else {
        actWrong.push(wr);
      }
    }

    resList.sort((a, b) =>
      String(b.resolution.resolvedAt || '').localeCompare(String(a.resolution.resolvedAt || ''))
    );

    return {
      activeGroupedShort: actShort,
      activeOverAlerts: actOver,
      activeWrongAlerts: actWrong,
      resolvedItems: resList,
    };
  }, [allGroupedShort, overPickAlerts, wrongSkuAlerts, resolutionsMap, catalogMap]);

  const activeGroupedShortRef = useRef(activeGroupedShort);
  activeGroupedShortRef.current = activeGroupedShort;

  // Signature primitif stabil untuk auto-kroscek (anti-loop saat parent re-render / timer 1 detik / productCatalog patch)
  const activeShortDiagSig = useMemo(() => {
    if (activeGroupedShort.length === 0) return '';
    return activeGroupedShort
      .map((g) => `${g.batchNoSj}:${g.sku}:${g.totalShortQty}:${g.failedLocations.join(',')}`)
      .sort()
      .join('|');
  }, [activeGroupedShort]);

  const initialTab: ObstacleTab =
    activeGroupedShort.length > 0
      ? 'short'
      : activeWrongAlerts.length > 0
        ? 'wrong'
        : activeOverAlerts.length > 0
          ? 'over'
          : resolvedItems.length > 0
            ? 'resolved'
            : 'short';
  const [activeTab, setActiveTab] = useState<ObstacleTab>(initialTab);

  // Reset pagination saat berpindah tab agar DOM selalu ringan
  useEffect(() => {
    setVisibleLimit(PAGE_CHUNK_SIZE);
  }, [activeTab]);

  const runCrosscheck = useCallback(async (isManualClick = false) => {
    const currentShort = activeGroupedShortRef.current;
    if (currentShort.length === 0) {
      setDiagMap((prev) => (prev.size > 0 ? new Map() : prev));
      return;
    }

    if (isManualClick) {
      const nowMs = Date.now();
      if (nowMs - lastManualResyncAtRef.current < 2000) return;
      lastManualResyncAtRef.current = nowMs;
    }

    const reqId = ++diagRequestIdRef.current;
    setLoadingDiag(true);
    try {
      const shortBySku = new Map<string, number>();
      const excludeBatches = new Set<string>();
      const failedLocsBySku = new Map<string, Set<string>>();
      for (const g of currentShort) {
        shortBySku.set(g.sku, (shortBySku.get(g.sku) || 0) + g.totalShortQty);
        if (g.batchNoSj) excludeBatches.add(g.batchNoSj);
        if (g.failedLocations.length > 0) {
          if (!failedLocsBySku.has(g.sku)) failedLocsBySku.set(g.sku, new Set());
          g.failedLocations.forEach((lk) => failedLocsBySku.get(g.sku)!.add(lk));
        }
      }
      const res = await diagnosePickingObstaclesForSkus(
        shortBySku,
        storePriorityRef.current,
        productCatalogRef.current,
        Array.from(excludeBatches),
        failedLocsBySku,
        { forceRefresh: isManualClick }
      );
      if (!isMountedRef.current || diagRequestIdRef.current !== reqId) return;

      setDiagMap(res);
      setLastResyncIso(new Date().toISOString());

      if (isManualClick) {
        let altFoundCount = 0;
        let blokFFoundCount = 0;
        for (const d of res.values()) {
          if (d.alternateWarehouseLocs.length > 0 && d.freeWarehouseAndKolianQty > 0) altFoundCount++;
          else if (d.freeBlokFQty > 0) blokFFoundCount++;
        }
        if (altFoundCount > 0 || blokFFoundCount > 0) {
          onShowToastRef.current(
            `Re-Sync selesai (${shortBySku.size} SKU kurang dicek, item Picked dilewati): ${
              altFoundCount > 0 ? `${altFoundCount} SKU ditemukan di Lokasi Alternatif (Lokasi 2)` : ''
            }${altFoundCount > 0 && blokFFoundCount > 0 ? ' · ' : ''}${
              blokFFoundCount > 0 ? `${blokFFoundCount} SKU tersedia di Blok F` : ''
            }.`,
            'success'
          );
        } else {
          onShowToastRef.current(
            `Re-Sync selesai (${shortBySku.size} SKU kurang dicek, item Picked dilewati): data lokasi & stok terbaru sudah dimuat.`,
            'info'
          );
        }
      }
    } catch (err: any) {
      if (!isMountedRef.current || diagRequestIdRef.current !== reqId) return;
      onShowToastRef.current(err?.message || 'Gagal melakukan Re-Sync stok & lokasi cadangan', 'error');
    } finally {
      if (isMountedRef.current && diagRequestIdRef.current === reqId) {
        setLoadingDiag(false);
      }
    }
  }, []);

  // Jalankan auto-kroscek HANYA saat daftar SKU kurang aktif benar-benar berubah (0 loop, 0 egress duplikat!)
  useEffect(() => {
    if (!activeShortDiagSig) {
      lastAutoDiagSigRef.current = '';
      setDiagMap((prev) => (prev.size > 0 ? new Map() : prev));
      return;
    }
    if (activeShortDiagSig === lastAutoDiagSigRef.current) return;
    lastAutoDiagSigRef.current = activeShortDiagSig;
    void runCrosscheck(false);
  }, [activeShortDiagSig, runCrosscheck]);

  const openInlineResolve = (key: string, defaultPreset: string) => {
    if (resolvingKey === key) {
      setResolvingKey(null);
      setResolveNote('');
      return;
    }
    setResolvingKey(key);
    setResolveNote(defaultPreset);
  };

  const handleConfirmResolve = async (params: {
    key: string;
    kind: PickingObstacleKind;
    batchNoSj: string;
    invoicePicking?: string;
    sku: string;
    nama_produk?: string;
    size?: string;
    qtySnapshot: number;
  }) => {
    setSavingResolveKey(params.key);
    try {
      const nextMap = await resolvePickingObstacleSupabase({
        key: params.key,
        kind: params.kind,
        batchNoSj: params.batchNoSj,
        invoicePicking: params.invoicePicking,
        sku: params.sku,
        nama_produk: params.nama_produk,
        size: params.size,
        qtySnapshot: params.qtySnapshot,
        note: resolveNote.trim() || RESOLVE_PRESETS[params.kind][0],
        resolvedBy: actorName || 'Admin',
      });
      setResolutionsMap(nextMap);
      onResolutionsChange?.(nextMap);
      setResolvingKey(null);
      setResolveNote('');
      onShowToast(`Hambatan ${params.sku} ditandai selesai (Resolve).`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan status Resolve', 'error');
    } finally {
      setSavingResolveKey(null);
    }
  };

  const handleUnresolve = async (item: ResolvedObstacleViewItem) => {
    setSavingResolveKey(item.resolutionKey);
    try {
      const nextMap = await unresolvePickingObstacleSupabase(item.resolutionKey, actorName || 'Admin');
      setResolutionsMap(nextMap);
      onResolutionsChange?.(nextMap);
      onShowToast(`Hambatan ${item.sku} dibuka kembali ke daftar aktif.`, 'info');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal membuka kembali status Resolve', 'error');
    } finally {
      setSavingResolveKey(null);
    }
  };

  const handleSendToBlokF = async (group: GroupedShortSku, diag: SkuObstacleDiagnosis) => {
    const actionKey = `bf::${group.key}`;
    setBusyActionKey(actionKey);
    try {
      const topLoc = diag.blokFLocs[0]?.lokasi || 'BLOK F';
      const sendQty = Math.min(group.totalShortQty, Math.max(1, diag.freeBlokFQty));
      const res = await sendShortageToBlokFPickingSupabase({
        parentBatchId: group.batchNoSj,
        marketplaceLabel,
        items: [
          {
            sku: group.sku,
            nama_produk: group.nama_produk,
            size: group.size,
            qty_req: sendQty,
            lokasi: topLoc,
          },
        ],
        blokFWaGroupTarget,
      });
      if (res.waSent) {
        onShowToast(
          `Tugas picking Blok F (${res.blokFSj}${res.invoicePicking ? ` · ${res.invoicePicking}` : ''}) + WA Blok F berhasil dikirim.`,
          'success'
        );
      } else {
        onShowToast(
          `Tugas picking Blok F (${res.blokFSj}${res.invoicePicking ? ` · ${res.invoicePicking}` : ''}) dibuat di App${res.waError ? `, Info WA: ${res.waError}` : '.'}`,
          res.waError ? 'warning' : 'success'
        );
      }
      onAfterPickingAction?.();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim tugas ke Blok F', 'error');
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleReopenWarehouse = async (group: GroupedShortSku, diag?: SkuObstacleDiagnosis) => {
    const actionKey = `wh::${group.key}`;
    setBusyActionKey(actionKey);
    try {
      const altLoc = diag?.alternateWarehouseLocs[0]?.lokasi;
      const preferredLocationsBySku = altLoc ? { [group.sku]: altLoc } : undefined;
      const res = await sendShortageToWarehousePickingSupabase(group.batchNoSj, actorName || 'Admin', {
        preferredLocationsBySku,
        excludeFailedLocations: true,
      });
      if (!res.success) {
        onShowToast(res.error || 'Tidak ada sisa yang perlu dibuka ulang di Warehouse.', 'warning');
      } else {
        const locChange = res.updatedLocationsBySku?.[group.sku];
        const locHint =
          locChange && locChange.isAlternate
            ? ` · Dialihkan ke Lokasi Baru: ${locChange.nextLokasi} (dari ${locChange.prevLokasi})`
            : altLoc
              ? ` · Diarahkan ke ${altLoc}`
              : '';
        onShowToast(
          `Sisa tugas picking Warehouse (${group.batchNoSj}) dibuka kembali${locHint}. Item yang sudah Picked tetap terkunci.`,
          'success'
        );
        onAfterPickingAction?.();
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal membuka ulang tugas Warehouse', 'error');
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleCopyWaReport = () => {
    const text = generatePickingObstaclesWaReport({
      marketplaceLabel,
      shortItems: activeGroupedShort.map((g) => ({
        sku: g.sku,
        nama_produk: g.nama_produk,
        size: g.size,
        shortQty: g.totalShortQty,
        batchNoSj: g.batchNoSj,
        orderNos: g.affectedOrders.map((o) => (o.orderSeqNo ? `#${o.orderSeqNo} ${o.orderNo}` : o.orderNo)),
        diagnosis: diagMap.get(g.sku),
      })),
      overPickAlerts: activeOverAlerts,
      wrongSkuAlerts: activeWrongAlerts,
    });
    navigator.clipboard.writeText(text);
    setCopiedReport(true);
    onShowToast('Laporan kendala picking aktif berhasil disalin untuk WhatsApp', 'info');
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const renderInlineResolvePanel = (params: {
    key: string;
    kind: PickingObstacleKind;
    batchNoSj: string;
    invoicePicking?: string;
    sku: string;
    nama_produk?: string;
    size?: string;
    qtySnapshot: number;
  }) => {
    if (resolvingKey !== params.key) return null;
    const presets = RESOLVE_PRESETS[params.kind];
    const isSaving = savingResolveKey === params.key;
    return (
      <div className="mt-2.5 p-3 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2.5">
        <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Tandai Hambatan Ini Selesai (Resolve)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const selected = resolveNote.trim() === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setResolveNote(preset)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  selected
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/70'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={resolveNote}
            onChange={(e) => setResolveNote(e.target.value)}
            placeholder="Catatan penyelesaian (mis. Sudah tarik dari Store GA / sudah #IN rak)..."
            className="flex-1 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleConfirmResolve(params)}
              className="py-2 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Simpan Resolve
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setResolvingKey(null);
                setResolveNote('');
              }}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
        </div>
      </div>
    );
  };

  const totalActiveAlerts =
    activeGroupedShort.length + activeOverAlerts.length + activeWrongAlerts.length;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92vh]">
        {/* Mobile drag handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                Hambatan Picking &amp; Kroscek Stok — {marketplaceLabel}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Re-Sync Delta khusus SKU belum terpicking (item berstatus <b className="text-emerald-700 dark:text-emerald-400">Picked</b> dilewati) untuk cek ketersediaan di lokasi alternatif, Blok F, &amp; Store.
              {lastResyncIso && (
                <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                  · Sync {new Date(lastResyncIso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void runCrosscheck(true)}
              disabled={loadingDiag}
              className="py-1.5 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100/80 text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDiag ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{loadingDiag ? 'Re-Sync...' : 'Re-Sync Lokasi (Delta)'}</span>
              <span className="sm:hidden">Re-Sync</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Bar (horizontal swipe on mobile) */}
        <div className="flex items-center gap-1.5 px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('short')}
            className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'short'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <PackageX className="w-3.5 h-3.5" />
            Kurang / Gagal Picking ({activeGroupedShort.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('over')}
            className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'over'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Lebih Ambil ({activeOverAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('wrong')}
            className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'wrong'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Salah Ambil SKU ({activeWrongAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('resolved')}
            className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              activeTab === 'resolved'
                ? 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white'
                : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Terselesaikan ({resolvedItems.length})
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          {/* TAB 1: SHORT PICK */}
          {activeTab === 'short' && (
            <>
              {activeGroupedShort.length === 0 ? (
                <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada produk kurang / gagal picking yang masih aktif saat ini.
                </div>
              ) : (
                <>
                  {activeGroupedShort.slice(0, visibleLimit).map((g) => {
                  const diag = diagMap.get(g.sku);
                  const orderNos = Array.from(new Set(g.affectedOrders.map((o) => o.orderNo)));
                  const suggestedReason = diag
                    ? `Gagal picking ${g.sku} (-${g.totalShortQty} pcs) — ${diag.rootCauseLabel}${
                        diag.storeStocks.length > 0
                          ? ` · Store: ${diag.storeStocks.slice(0, 3).map((s) => `${s.store} [${s.qty}]`).join(', ')}`
                          : ''
                      }`
                    : `Gagal picking ${g.sku} (-${g.totalShortQty} pcs)`;

                  const defaultResolvePreset =
                    diag?.rootCause === 'HANYA_DI_STORE'
                      ? 'Sudah tarik stok dari Store'
                      : RESOLVE_PRESETS.short[0];

                  return (
                    <div
                      key={g.key}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3.5 space-y-3"
                    >
                      {/* Top row: SKU, qty short, diagnosis pill */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                              {g.sku}
                            </span>
                            {g.size && g.size !== '-' && (
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 text-[11px]">
                                Size {g.size}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 font-bold text-rose-600 dark:text-rose-400 text-[11px]">
                              Kurang {g.totalShortQty} pcs
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              Batch: {g.batchNoSj}
                              {g.invoicePicking ? ` · ${g.invoicePicking}` : ''}
                            </span>
                          </div>
                          <div className="text-slate-700 dark:text-slate-300 font-medium mt-0.5">
                            {g.nama_produk}
                            {g.size && g.size !== '-' ? ` · Size ${g.size}` : ''}
                          </div>
                        </div>

                        {loadingDiag && !diag ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 shrink-0">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Menganalisa stok...
                          </span>
                        ) : diag ? (
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 ${
                              ROOT_CAUSE_BADGE[diag.rootCause]
                            }`}
                          >
                            {diag.rootCauseLabel}
                          </span>
                        ) : null}
                      </div>

                      {/* Affected Orders */}
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-3 py-2">
                        <span className="font-bold text-slate-800 dark:text-slate-100">Pesanan Terdampak: </span>
                        {g.affectedOrders.map((o, idx) => (
                          <span key={`${o.orderNo}-${idx}`} className="inline-block mr-2">
                            {o.orderSeqNo ? <b className="font-mono text-indigo-600 dark:text-indigo-400">#{o.orderSeqNo}</b> : null}{' '}
                            <span className="font-mono font-semibold">{o.orderNo}</span>
                            {o.recipientName ? ` (${o.recipientName})` : ''} ×{o.shortQty}
                            {idx < g.affectedOrders.length - 1 ? ',' : ''}
                          </span>
                        ))}
                      </div>

                      {/* Stock Crosscheck Breakdown */}
                      {diag && (
                        <div className="space-y-2">
                          {/* Highlight Lokasi Alternatif (Lokasi 2) hasil Re-Sync */}
                          {diag.alternateWarehouseLocs.length > 0 && diag.freeWarehouseAndKolianQty > 0 && (
                            <div className="p-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="font-bold">Lokasi Alternatif (Lokasi 2) Ditemukan:</span>
                                {diag.alternateWarehouseLocs.map((alt) => (
                                  <span
                                    key={alt.lokasi}
                                    className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono font-bold text-[10.5px]"
                                  >
                                    {alt.lokasi} [{alt.qty}]
                                  </span>
                                ))}
                              </div>
                              {diag.failedOriginalLocs.length > 0 && (
                                <span className="text-[10.5px] text-emerald-800/80 dark:text-emerald-300/80 font-mono">
                                  Lokasi gagal awal: {diag.failedOriginalLocs.map((f) => `${f.lokasi} [${f.liveQty}]`).join(', ')}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                            {diag.rootCauseHint}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                            {/* Warehouse + Kolian */}
                            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                                <MapPin className="w-3 h-3" /> Warehouse &amp; Kolian
                              </div>
                              <div className="mt-1 space-y-0.5">
                                {diag.warehouseLocs.length + diag.kolianLocs.length > 0 ? (
                                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                                    {[...diag.warehouseLocs, ...diag.kolianLocs]
                                      .map((l) => `${l.lokasi} (${l.qty})`)
                                      .join(', ')}
                                  </span>
                                ) : (
                                  <span className="font-bold text-rose-600 dark:text-rose-400">Kosong (0 pcs)</span>
                                )}
                                {diag.failedOriginalLocs.length > 0 && (
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    Awal: {diag.failedOriginalLocs.map((f) => `${f.lokasi}(${f.liveQty})`).join(', ')}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Blok F */}
                            <div className="p-2.5 rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-indigo-50/40 dark:bg-indigo-950/30">
                              <div className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                                Zona Blok F
                              </div>
                              <div className="mt-1">
                                {diag.blokFLocs.length > 0 ? (
                                  <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                    {diag.blokFLocs.map((l) => `${l.lokasi} (${l.qty})`).join(', ')}
                                  </span>
                                ) : (
                                  <span className="font-bold text-rose-600 dark:text-rose-400">Kosong (0 pcs)</span>
                                )}
                              </div>
                            </div>

                            {/* Store Stocks — MANDATORY BOLD RED */}
                            <div className="p-2.5 rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20">
                              <div className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">
                                Stok Store (Master)
                              </div>
                              <div className="mt-1 font-bold text-rose-600 dark:text-rose-400">
                                {diag.storeStocks.length > 0
                                  ? diag.storeStocks
                                      .slice(0, 5)
                                      .map((s) => `${s.store} [${s.qty}]`)
                                      .join(' · ')
                                  : 'Kosong (Semua Store 0)'}
                              </div>
                            </div>

                            {/* Antrean Batch Lain & Mutasi #IN / #OUT */}
                            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Antrean &amp; Mutasi 24 Jam
                              </div>
                              <div className="mt-1 space-y-0.5">
                                {diag.holdingBatches.length > 0 ? (
                                  <div className="text-amber-700 dark:text-amber-300 font-semibold">
                                    Ditahan {diag.holdingBatches.length} batch ({diag.activeReservedQty} pcs):{' '}
                                    <span className="font-mono">
                                      {diag.holdingBatches
                                        .slice(0, 2)
                                        .map((b) => `${b.no_sj}(${b.qty})`)
                                        .join(', ')}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="text-slate-500">Tidak ada antrean batch lain</div>
                                )}
                                {diag.recentInToday.length > 0 && (
                                  <div className="text-emerald-700 dark:text-emerald-400 font-semibold text-[10px]">
                                    #IN baru: +{diag.recentInToday.reduce((s, r) => s + r.qty, 0)} pcs @ {diag.recentInToday[0].lokasi} ({diag.recentInToday[0].operator})
                                  </div>
                                )}
                                {diag.perbaikanLocs.length > 0 && (
                                  <div className="text-slate-500 text-[10px]">
                                    Perbaikan/Sortir: {diag.perbaikanLocs.map((l) => `${l.lokasi}(${l.qty})`).join(', ')}
                                  </div>
                                )}
                                {diag.recentOutToday.length > 0 && (
                                  <div className="text-slate-500 text-[10px]">
                                    #OUT 24 jam terakhir: {diag.recentOutToday.reduce((s, r) => s + r.qty, 0)} pcs ({diag.recentOutToday[0].operator} @ {diag.recentOutToday[0].lokasi})
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 1-Click Follow-Up Actions + Resolve */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {diag && diag.alternateWarehouseLocs.length > 0 && diag.freeWarehouseAndKolianQty > 0 ? (
                          <button
                            type="button"
                            disabled={busyActionKey === `wh::${g.key}`}
                            onClick={() => handleReopenWarehouse(g, diag)}
                            className="py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                          >
                            {busyActionKey === `wh::${g.key}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            Lanjutkan Sisa Picking → {diag.alternateWarehouseLocs[0].lokasi}
                          </button>
                        ) : (
                          <>
                            {diag && diag.freeBlokFQty > 0 && (
                              <button
                                type="button"
                                disabled={busyActionKey === `bf::${g.key}`}
                                onClick={() => handleSendToBlokF(g, diag)}
                                className="py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                              >
                                {busyActionKey === `bf::${g.key}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Send className="w-3.5 h-3.5" />
                                )}
                                Kirim Sisa ke Picking Blok F
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busyActionKey === `wh::${g.key}`}
                              onClick={() => handleReopenWarehouse(g, diag)}
                              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {busyActionKey === `wh::${g.key}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                              Lanjutkan Sisa Picking Warehouse
                            </button>
                          </>
                        )}

                        {onMoveOrdersToPending && orderNos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onMoveOrdersToPending(orderNos, suggestedReason)}
                            className="py-2 px-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/40 hover:bg-rose-100/70 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5"
                          >
                            <PauseCircle className="w-3.5 h-3.5" />
                            Pindahkan ke Pending ({orderNos.length})
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openInlineResolve(g.resolutionKey, defaultResolvePreset)}
                          className="py-2 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/80 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 sm:ml-auto"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Tandai Resolve
                        </button>
                      </div>

                      {renderInlineResolvePanel({
                        key: g.resolutionKey,
                        kind: 'short',
                        batchNoSj: g.batchNoSj,
                        invoicePicking: g.invoicePicking,
                        sku: g.sku,
                        nama_produk: g.nama_produk,
                        size: g.size,
                        qtySnapshot: g.totalShortQty,
                      })}
                    </div>
                  );
                  })}
                  {activeGroupedShort.length > visibleLimit && (
                    <div className="pt-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((prev) => prev + PAGE_CHUNK_SIZE)}
                        className="py-2 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        Tampilkan +{Math.min(PAGE_CHUNK_SIZE, activeGroupedShort.length - visibleLimit)} lainnya (sisa {activeGroupedShort.length - visibleLimit})
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 2: OVER PICK */}
          {activeTab === 'over' && (
            <>
              {activeOverAlerts.length === 0 ? (
                <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada temuan lebih ambil (Over-Pick) aktif pada batch saat ini.
                </div>
              ) : (
                <>
                  {activeOverAlerts.slice(0, visibleLimit).map((ov, idx) => {
                  const ovMaster = lookupProductBySku(ov.sku, catalogMap, ov.nama_produk);
                  const ovName = ovMaster.nama_produk || ov.nama_produk || ov.sku;
                  const ovSize = ovMaster.size && ovMaster.size !== '-' ? ovMaster.size : '';
                  const rKey = buildPickingObstacleKey('over', ov.invoicePicking || ov.batchNoSj, ov.sku);
                  return (
                    <div
                      key={`${ov.invoicePicking}-${ov.sku}-${idx}`}
                      className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                            {ov.sku}
                          </span>
                          {ovSize && (
                            <span className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-amber-200 dark:border-amber-800 font-bold text-slate-800 dark:text-slate-200 text-[11px]">
                              Size {ovSize}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-bold text-[11px]">
                            Lebih +{ov.overQty} pcs (Target {ov.reqQty} · Scan {ov.actualOutQty})
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {ov.batchNoSj} · {ov.invoicePicking}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 font-medium">
                        {ovName}
                        {ovSize ? ` · Size ${ovSize}` : ''}
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          Rak: <b className="font-mono">{ov.lokasiPicked}</b> · Picker: <b>{ov.pickerName}</b> —{' '}
                          <span className="font-semibold text-amber-800 dark:text-amber-300">
                            Instruksi: Kembalikan {ov.overQty} pcs ke rak asal dengan scan WA <span className="font-mono">#IN</span>.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openInlineResolve(rKey, RESOLVE_PRESETS.over[0])}
                          className="py-1.5 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Tandai Resolve
                        </button>
                      </div>
                      {renderInlineResolvePanel({
                        key: rKey,
                        kind: 'over',
                        batchNoSj: ov.batchNoSj,
                        invoicePicking: ov.invoicePicking,
                        sku: ov.sku,
                        nama_produk: ovName,
                        size: ovSize || '-',
                        qtySnapshot: ov.overQty,
                      })}
                    </div>
                  );
                  })}
                  {activeOverAlerts.length > visibleLimit && (
                    <div className="pt-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((prev) => prev + PAGE_CHUNK_SIZE)}
                        className="py-2 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        Tampilkan +{Math.min(PAGE_CHUNK_SIZE, activeOverAlerts.length - visibleLimit)} lainnya (sisa {activeOverAlerts.length - visibleLimit})
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 3: WRONG SKU */}
          {activeTab === 'wrong' && (
            <>
              {activeWrongAlerts.length === 0 ? (
                <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada temuan salah ambil SKU aktif di luar daftar picking pada batch saat ini.
                </div>
              ) : (
                <>
                  {activeWrongAlerts.slice(0, visibleLimit).map((wr, idx) => {
                  const wrMaster = lookupProductBySku(wr.sku, catalogMap);
                  const wrName = wrMaster.found ? wrMaster.nama_produk : '';
                  const wrSize = wrMaster.size && wrMaster.size !== '-' ? wrMaster.size : '';
                  const rKey = buildPickingObstacleKey('wrong', wr.invoicePicking || wr.batchNoSj, wr.sku);
                  return (
                    <div
                      key={`${wr.invoicePicking}-${wr.sku}-${idx}`}
                      className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-rose-700 dark:text-rose-300">
                            {wr.sku}
                          </span>
                          {wrSize && (
                            <span className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-rose-200 dark:border-rose-800 font-bold text-slate-800 dark:text-slate-200 text-[11px]">
                              Size {wrSize}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-900/70 text-rose-700 dark:text-rose-300 font-bold text-[11px]">
                            Salah Ambil ×{wr.qty} pcs (Tidak ada di daftar batch)
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {wr.batchNoSj} · {wr.invoicePicking}
                        </span>
                      </div>
                      {wrName && (
                        <div className="text-slate-700 dark:text-slate-300 font-medium">
                          {wrName}
                          {wrSize ? ` · Size ${wrSize}` : ''}
                        </div>
                      )}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-[11px] text-slate-700 dark:text-slate-300">
                          Diambil dari rak: <b className="font-mono">{wr.lokasi}</b> · Picker: <b>{wr.pickerName}</b> —{' '}
                          <span className="font-bold text-rose-700 dark:text-rose-400">
                            Instruksi: Jangan dipacking! Kembalikan barang ke rak {wr.lokasi} dengan scan WA <span className="font-mono">#IN</span>.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openInlineResolve(rKey, RESOLVE_PRESETS.wrong[0])}
                          className="py-1.5 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Tandai Resolve
                        </button>
                      </div>
                      {renderInlineResolvePanel({
                        key: rKey,
                        kind: 'wrong',
                        batchNoSj: wr.batchNoSj,
                        invoicePicking: wr.invoicePicking,
                        sku: wr.sku,
                        nama_produk: wrName || wr.sku,
                        size: wrSize || '-',
                        qtySnapshot: wr.qty,
                      })}
                    </div>
                  );
                  })}
                  {activeWrongAlerts.length > visibleLimit && (
                    <div className="pt-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((prev) => prev + PAGE_CHUNK_SIZE)}
                        className="py-2 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        Tampilkan +{Math.min(PAGE_CHUNK_SIZE, activeWrongAlerts.length - visibleLimit)} lainnya (sisa {activeWrongAlerts.length - visibleLimit})
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 4: RESOLVED / TERSELESAIKAN */}
          {activeTab === 'resolved' && (
            <>
              {resolvedItems.length === 0 ? (
                <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                  Belum ada hambatan picking yang ditandai selesai (Resolve) pada batch aktif.
                </div>
              ) : (
                <>
                  {resolvedItems.slice(0, visibleLimit).map((it) => {
                  const isBusy = savingResolveKey === it.resolutionKey;
                  return (
                    <div
                      key={it.resolutionKey}
                      className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-200 text-[10.5px] font-bold">
                              <CheckCircle2 className="w-3 h-3" /> Resolved
                            </span>
                            <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                              {it.sku}
                            </span>
                            {it.size && it.size !== '-' && (
                              <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 text-[11px]">
                                Size {it.size}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                              {it.summaryLabel}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              Batch: {it.batchNoSj}
                              {it.invoicePicking ? ` · ${it.invoicePicking}` : ''}
                            </span>
                          </div>
                          <div className="text-slate-700 dark:text-slate-300 font-medium mt-0.5">
                            {it.nama_produk}
                            {it.size && it.size !== '-' ? ` · Size ${it.size}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUnresolve(it)}
                          className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0 self-start disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                          Buka Lagi
                        </button>
                      </div>
                      {it.affectedOrdersText && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Pesanan: </span>
                          {it.affectedOrdersText}
                        </div>
                      )}
                      <div className="text-[11px] text-emerald-900 dark:text-emerald-200 bg-white/80 dark:bg-slate-900/60 border border-emerald-200/80 dark:border-emerald-900/60 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <b>Catatan:</b> {it.resolution.note || 'Diselesaikan oleh Admin'}
                        </span>
                        <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          Oleh <b>{it.resolution.resolvedBy}</b> · {formatResolvedAtId(it.resolution.resolvedAt)}
                        </span>
                      </div>
                    </div>
                  );
                  })}
                  {resolvedItems.length > visibleLimit && (
                    <div className="pt-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((prev) => prev + PAGE_CHUNK_SIZE)}
                        className="py-2 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        Tampilkan +{Math.min(PAGE_CHUNK_SIZE, resolvedItems.length - visibleLimit)} lainnya (sisa {resolvedItems.length - visibleLimit})
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Temuan aktif: <b>{totalActiveAlerts}</b> ({activeGroupedShort.length} kurang · {activeOverAlerts.length} lebih · {activeWrongAlerts.length} salah SKU)
            {resolvedItems.length > 0 && (
              <span className="ml-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                · {resolvedItems.length} terselesaikan
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWaReport}
              disabled={totalActiveAlerts === 0}
              className="py-2 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 disabled:opacity-50"
            >
              {copiedReport ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              Salin Laporan WA
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 text-white"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const OnlinePickingObstaclesModal = React.memo(OnlinePickingObstaclesModalInner);
