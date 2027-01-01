import { PengecekanSJRecord, PengecekanSJItem, PengecekanSJDraft, ProductItem } from '../types';
import { supabaseFetch, supabaseFetchAllPages, fetchSupabaseWatermark } from './supabase';
import { fetchWithDeltaSync } from './gasSync';
import { saveSJDraftsToDb, loadSJDraftsFromDb, deleteSJDraftFromDb, getLocalDbMeta, setLocalDbMeta } from './localDb';
import { resolveProductName, resolveProductDisplaySize, extractSizeFromSku, isRealSize, isCorruptedColorCodeSize } from '../utils/sortUtils';
import { buildProductLookupMap, lookupProductBySku } from '../utils/productLookup';
import { recordActivity } from './activityLogService';

const CACHE_KEY_RECORDS = 'wms_cached_pengecekan_sj_records';
const CACHE_KEY_LEGACY = 'wms_cached_tarikan_md';
const CACHE_KEY_DRAFTS = 'wms_cached_pengecekan_sj_drafts';
const CACHE_KEY_OFFLINE_QUEUE = 'wms_offline_queue_pengecekan_sj';
const IDB_CACHE_KEY_RECORDS = 'pengecekan_sj_records_cache';
const IDB_WATERMARK_KEY_RECORDS = 'pengecekan_sj_sync_watermark_v1';
const LS_CACHE_SLICE_LIMIT = 60;
const PENGECEKAN_SWR_TTL_MS = 60 * 1000;

let memoryPengecekanCache: PengecekanSJRecord[] | null = null;
let memoryPengecekanLastFetch = 0;
let inflightPengecekanPromise: Promise<PengecekanSJRecord[]> | null = null;

async function persistPengecekanSJCache(records: PengecekanSJRecord[]): Promise<void> {
  // 1. Store full list in IndexedDB (no 5MB quota truncation)
  try {
    await setLocalDbMeta(IDB_CACHE_KEY_RECORDS, records);
  } catch (err) {
    console.warn('Gagal menyimpan cache lengkap pengecekan_sj ke IndexedDB:', err);
  }
  // 2. Store lightweight slice in localStorage for instant 0ms startup
  try {
    localStorage.setItem(CACHE_KEY_RECORDS, JSON.stringify(records.slice(0, LS_CACHE_SLICE_LIMIT)));
  } catch {
    try {
      localStorage.setItem(CACHE_KEY_RECORDS, JSON.stringify(records.slice(0, 20)));
    } catch {}
  }
}

/**
 * Normalizes any date string (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, etc.)
 * into a valid PostgreSQL DATE format: YYYY-MM-DD.
 */
export function normalizeDateToIso(dateStr?: string | null): string {
  if (!dateStr || typeof dateStr !== 'string') return new Date().toISOString().slice(0, 10);
  const trimmed = dateStr.trim();
  if (!trimmed) return new Date().toISOString().slice(0, 10);

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // YYYY/MM/DD or YYYY.MM.DD
  const ymdMatch = trimmed.match(/^(\d{4})[\/\.](\d{1,2})[\/\.](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Try standard parse
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return new Date().toISOString().slice(0, 10);
}

export async function savePengecekanSJToSupabase(record: PengecekanSJRecord): Promise<boolean> {
  try {
    const cleanNoSj = String(record.no_sj || '').trim();
    if (!cleanNoSj) {
      throw new Error('Nomor Surat Jalan (no_sj) tidak boleh kosong.');
    }

    const nowIso = new Date().toISOString();
    const encodedNoSj = encodeURIComponent(cleanNoSj);

    // 1. Cek entri existing berdasarkan no_sj agar update berjalan atomik (PATCH) tanpa risiko hilang di tengah jalan
    let existingRows: Array<{ id: string }> = [];
    try {
      const found = await supabaseFetch<Array<{ id: string }>>(
        'pengecekan_sj',
        'GET',
        null,
        `select=id&no_sj=eq.${encodedNoSj}&order=created_at.desc`
      );
      if (Array.isArray(found)) existingRows = found;
    } catch (chkErr) {
      console.warn('Peringatan saat cek existing no_sj:', chkErr);
    }

    // 2. Validasi UUID format
    const isUuid = typeof record.id === 'string' && 
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(record.id);

    // 3. Normalisasi status & status komparasi sesuai CHECK constraints database
    const rawStatus = (record.status || 'pending').toLowerCase();
    const validStatus = ['pending', 'selesai', 'deleted'].includes(rawStatus)
      ? (rawStatus === 'deleted' ? 'DELETED' : rawStatus)
      : (rawStatus === 'selisih' ? 'selesai' : 'pending'); // Pengecekan_sj table only accepts pending, selesai, DELETED

    const validKomparasi = record.status_komparasi === 'SELISIH' ? 'SELISIH' : 'COCOK';

    // 4. Bersihkan daftar item
    const safeItems: PengecekanSJItem[] = Array.isArray(record.items) ? record.items.map((it: any) => ({
      id: String(it.id || `${cleanNoSj}-${it.sku || ''}`),
      no_sj: cleanNoSj,
      source: String(it.source || record.source || 'Gudang Pusat'),
      destination: String(it.destination || record.destination || 'Outlet'),
      tanggal_sj: normalizeDateToIso(it.tanggal_sj || record.tanggal_sj),
      sku: String(it.sku || '').trim().toUpperCase(),
      nama_produk: String(it.nama_produk || it.nama_barang || it.sku || ''),
      size: it.size ? String(it.size) : undefined,
      category: String(it.category || ''),
      qty_sj: Number(it.qty_sj || 0),
      qty_scan: Number(it.qty_scan || it.qty_terima || 0),
      selisih: Number(it.selisih || 0),
      status_item: it.status_item || (Number(it.qty_scan || it.qty_terima || 0) === Number(it.qty_sj || 0) ? 'COCOK' : (Number(it.qty_scan || it.qty_terima || 0) < Number(it.qty_sj || 0) ? 'KURANG' : 'LEBIH')),
      status_sj: (validStatus === 'DELETED' ? 'selesai' : validStatus) as 'pending' | 'cocok' | 'selisih' | 'selesai',
      is_unexpected: Boolean(it.is_unexpected),
      submitted_by: String(it.submitted_by || record.submitted_by || 'Petugas'),
      catatan: String(it.catatan || record.catatan || ''),
      created_at: it.created_at || nowIso,
    })) : [];

    const totalQtySj = Number(record.total_qty_sj) || safeItems.reduce((s, i) => s + (i.qty_sj || 0), 0);
    const totalQtyTerima = Number(record.total_qty_terima) || safeItems.reduce((s, i) => s + (i.qty_scan || 0), 0);
    const totalSku = Number(record.total_sku) || safeItems.length;

    const insertPayload = {
      ...(isUuid ? { id: record.id } : {}),
      no_sj: cleanNoSj,
      tanggal_sj: normalizeDateToIso(record.tanggal_sj),
      source: String(record.source || 'Gudang Pusat').trim(),
      destination: String(record.destination || 'Outlet').trim(),
      status: validStatus,
      status_komparasi: validKomparasi,
      total_qty_sj: totalQtySj,
      total_qty_terima: totalQtyTerima,
      total_sku: totalSku,
      submitted_by: String(record.submitted_by || 'Petugas').trim(),
      catatan: String(record.catatan || '').trim(),
      items: safeItems,
      items_json: JSON.stringify(safeItems),
      sync_status: 'synced',
      created_at: record.created_at || nowIso,
      updated_at: nowIso
    };

    const savedId = existingRows[0]?.id;
    if (savedId) {
      const patchPayload = { ...insertPayload };
      delete (patchPayload as any).id;
      await supabaseFetch('pengecekan_sj', 'PATCH', patchPayload, `id=eq.${encodeURIComponent(savedId)}`);
      // Bersihkan duplikat tambahan (jika pernah ada) SETELAH PATCH utama berhasil
      if (existingRows.length > 1) {
        const extraIds = existingRows.slice(1).map((r) => r.id).filter(Boolean);
        for (const extraId of extraIds) {
          await supabaseFetch('pengecekan_sj', 'DELETE', null, `id=eq.${encodeURIComponent(extraId)}`).catch(() => {});
        }
      }
    } else {
      await supabaseFetch('pengecekan_sj', 'POST', [insertPayload]);
    }

    // Auto-tutup antrean picking_list & lepas lock 'Dipesan' ketika Pengecekan SJ selesai (non-blocking)
    if (validStatus === 'selesai' && cleanNoSj) {
      try {
        const [{ autoClosePickingTasksForBatches }, { invalidateBinReservationsCache }] =
          await Promise.all([
            import('./pickingZoneAndAuditService'),
            import('./stockReservationService'),
          ]);
        await autoClosePickingTasksForBatches([cleanNoSj], 'packed_or_shipped');
        invalidateBinReservationsCache();
      } catch (closeErr) {
        console.warn('[PengecekanSJ] Gagal auto-tutup picking_list (non-blocking):', closeErr);
      }
    }

    // Update cache lokal (IndexedDB + localStorage slice) langsung agar sinkron seketika
    try {
      const cached = await getCachedPengecekanSJListAsync();
      const sanitizedRecord: PengecekanSJRecord = {
        ...record,
        id: savedId || record.id,
        no_sj: cleanNoSj,
        tanggal_sj: normalizeDateToIso(record.tanggal_sj),
        status: validStatus as any,
        status_komparasi: validKomparasi as any,
        total_qty_sj: totalQtySj,
        total_qty_terima: totalQtyTerima,
        total_sku: totalSku,
        items: safeItems,
        items_json: JSON.stringify(safeItems),
        sync_status: 'synced',
        updated_at: nowIso
      };
      const updatedCache = [sanitizedRecord, ...cached.filter(r => r.no_sj !== cleanNoSj)];
      memoryPengecekanCache = updatedCache;
      memoryPengecekanLastFetch = Date.now();
      await persistPengecekanSJCache(updatedCache);
      // Pertahankan watermark server (jangan reset ke null agar tidak memicu full-fetch 26 MB!).
      // Hanya sesuaikan selisih totalCount baris untuk insert/dedup lokal; biarkan maxUpdatedAt
      // tetap di timestamp server terakhir agar delta `updated_at=gt.<wm>` menangkap perubahan
      // sendiri maupun perangkat lain secara hemat egress.
      const existingLocalWm = await getLocalDbMeta<{ maxUpdatedAt?: string; totalCount?: number }>(
        IDB_WATERMARK_KEY_RECORDS
      ).catch(() => null);
      if (existingLocalWm?.maxUpdatedAt && typeof existingLocalWm.totalCount === 'number') {
        const countDelta = savedId ? 1 - existingRows.length : 1;
        await setLocalDbMeta(IDB_WATERMARK_KEY_RECORDS, {
          maxUpdatedAt: existingLocalWm.maxUpdatedAt,
          totalCount: Math.max(0, existingLocalWm.totalCount + countDelta),
        }).catch(() => {});
      }
    } catch {}

    return true;
  } catch (err) {
    console.error('Error saat savePengecekanSJToSupabase:', err);
    throw err;
  }
}

export async function editPengecekanSJ(record: PengecekanSJRecord): Promise<boolean> {
  return savePengecekanSJToSupabase(record);
}

export const PENGECEKAN_SJ_COLUMNS = 'id,no_sj,tanggal_sj,source,destination,status,status_komparasi,total_qty_sj,total_qty_terima,total_sku,submitted_by,catatan,items,sync_status,created_at,updated_at';

export async function fetchPengecekanSJFromSupabase(limit = 0): Promise<PengecekanSJRecord[]> {
  try {
    const rawData =
      limit > 0
        ? await supabaseFetch<any[]>(
            'pengecekan_sj',
            'GET',
            null,
            `select=${PENGECEKAN_SJ_COLUMNS}&order=created_at.desc,id.desc&limit=${limit}`
          )
        : await supabaseFetchAllPages<any>(
            'pengecekan_sj',
            `select=${PENGECEKAN_SJ_COLUMNS}&order=created_at.desc,id.desc`,
            100000,
            250,
            4
          );
    return normalizeRecords(rawData);
  } catch (err) {
    console.warn('Gagal fetchPengecekanSJFromSupabase via direct REST:', err);
    return [];
  }
}

export async function deletePengecekanSJFromSupabase(no_sj: string): Promise<boolean> {
  try {
    const cleanNoSj = String(no_sj || '').trim();
    if (!cleanNoSj) return false;
    const encodedNoSj = encodeURIComponent(cleanNoSj);
    await supabaseFetch('pengecekan_sj', 'DELETE', null, `no_sj=eq.${encodedNoSj}`);
    recordActivity({
      module: 'pengiriman',
      subModule: 'pengecekan_sj',
      action: 'delete',
      severity: 'critical',
      entityType: 'pengecekan_sj',
      entityId: cleanNoSj,
      summary: `Hapus riwayat pengecekan SJ ${cleanNoSj}`,
    });

    // Hapus juga dari cache lokal (IndexedDB + localStorage)
    try {
      const cached = await getCachedPengecekanSJListAsync();
      const updatedCache = cached.filter(r => r.no_sj !== cleanNoSj);
      const removedCount = Math.max(0, cached.length - updatedCache.length);
      memoryPengecekanCache = updatedCache;
      memoryPengecekanLastFetch = Date.now();
      await persistPengecekanSJCache(updatedCache);
      // Pertahankan maxUpdatedAt & kurangi totalCount lokal sesuai baris yang dihapus
      // agar penghapusan sendiri tidak memaksa full-fetch 26 MB pada panggilan berikutnya.
      const existingLocalWm = await getLocalDbMeta<{ maxUpdatedAt?: string; totalCount?: number }>(
        IDB_WATERMARK_KEY_RECORDS
      ).catch(() => null);
      if (existingLocalWm?.maxUpdatedAt && typeof existingLocalWm.totalCount === 'number' && removedCount > 0) {
        await setLocalDbMeta(IDB_WATERMARK_KEY_RECORDS, {
          maxUpdatedAt: existingLocalWm.maxUpdatedAt,
          totalCount: Math.max(0, existingLocalWm.totalCount - removedCount),
        }).catch(() => {});
      }
    } catch {}

    return true;
  } catch (err) {
    console.error('Gagal deletePengecekanSJFromSupabase:', err);
    return false;
  }
}

function normalizeRecords(rawData: any[]): PengecekanSJRecord[] {
  if (!Array.isArray(rawData) || rawData.length === 0) return [];
  const grouped = new Map<string, { rec: PengecekanSJRecord; itemsMap: Map<string, PengecekanSJItem> }>();
  
  rawData.forEach(row => {
    let items: any[] = [];
    if (Array.isArray(row.items)) {
      items = row.items;
    } else if (typeof row.items_json === 'string') {
      try { items = JSON.parse(row.items_json); } catch {}
    } else if (typeof row.items === 'string') {
      try { items = JSON.parse(row.items); } catch {}
    } else if (row.sku) {
      items = [{
        sku: String(row.sku),
        nama_barang: String(row.nama_barang || row.nama || ''),
        qty_sj: Number(row.qty_sj || 0),
        qty_terima: Number(row.qty_terima || row.qty || 0),
      }];
    }

    const noSj = String(row.no_sj || row.no_pesanan || row.id || '').trim();
    if (!noSj) return;
    const source = String(row.source || 'Gudang Pusat').trim();
    const destination = String(row.destination || 'Outlet').trim();
    const key = `${noSj}|${source}|${destination}`;

    if (!grouped.has(key)) {
      grouped.set(key, {
        rec: {
          id: row.id,
          no_sj: noSj,
          tanggal_sj: row.tanggal_sj || row.tanggal || row.created_at || '',
          source: source,
          destination: destination,
          status: row.status || 'pending',
          status_komparasi: row.status_komparasi || 'COCOK',
          total_qty_sj: Number(row.total_qty_sj || 0),
          total_qty_terima: Number(row.total_qty_terima || 0),
          total_sku: Number(row.total_sku || 0),
          submitted_by: row.submitted_by || row.user || 'Petugas',
          catatan: row.catatan || '',
          items: [],
          created_at: row.created_at || new Date().toISOString(),
          updated_at: row.updated_at || new Date().toISOString(),
          sync_status: 'synced',
        },
        itemsMap: new Map<string, PengecekanSJItem>()
      });
    }

    const group = grouped.get(key)!;
    items.forEach(it => {
      const sku = String(it.sku).trim();
      if (!sku) return;
      if (group.itemsMap.has(sku)) {
        const existing = group.itemsMap.get(sku)!;
        existing.qty_sj += Number(it.qty_sj || 0);
        existing.qty_scan += Number(it.qty_scan || it.qty_terima || 0);
        existing.selisih = existing.qty_scan - existing.qty_sj;
        existing.status_item = existing.qty_scan === existing.qty_sj ? 'COCOK' : (existing.qty_scan < existing.qty_sj ? 'KURANG' : 'LEBIH');
      } else {
        const cleanSku = sku.toUpperCase().trim();
        const resolvedName = resolveProductName(cleanSku, String(it.nama_produk || it.nama_barang || it.nama || ''));
        let rawSize = it.size ? String(it.size).trim() : undefined;
        if (rawSize && !isRealSize(rawSize)) {
          const fromSku = extractSizeFromSku(cleanSku);
          rawSize = (fromSku && fromSku !== '-') ? fromSku : 'Default';
        } else if (!rawSize) {
          const fromSku = extractSizeFromSku(cleanSku);
          if (fromSku && fromSku !== '-') {
            rawSize = fromSku;
          }
        }
        group.itemsMap.set(sku, {
          id: it.id ? String(it.id) : undefined,
          no_sj: row.no_sj,
          source: row.source,
          destination: row.destination,
          tanggal_sj: row.tanggal_sj,
          sku: sku,
          nama_produk: resolvedName,
          size: rawSize,
          category: it.category ? String(it.category) : undefined,
          qty_sj: Number(it.qty_sj || 0),
          qty_scan: Number(it.qty_scan || it.qty_terima || 0),
          selisih: Number(it.qty_scan || it.qty_terima || 0) - Number(it.qty_sj || 0),
          status_item: Number(it.qty_scan || it.qty_terima || 0) === Number(it.qty_sj || 0) ? 'COCOK' : (Number(it.qty_scan || it.qty_terima || 0) < Number(it.qty_sj || 0) ? 'KURANG' : 'LEBIH'),
          is_unexpected: Boolean(it.is_unexpected || Number(it.qty_sj || 0) === 0),
          submitted_by: it.submitted_by ? String(it.submitted_by) : row.submitted_by,
          catatan: it.catatan ? String(it.catatan) : undefined,
          created_at: it.created_at || row.created_at,
        });
      }
    });
  });

  return Array.from(grouped.values()).map(g => {
    g.rec.items = Array.from(g.itemsMap.values());
    return g.rec;
  });
}

export function getCachedPengecekanSJList(): PengecekanSJRecord[] {
  try {
    const cached = localStorage.getItem(CACHE_KEY_RECORDS);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch {}
  return [];
}

export async function getCachedPengecekanSJListAsync(): Promise<PengecekanSJRecord[]> {
  try {
    const fromIdb = await getLocalDbMeta<PengecekanSJRecord[]>(IDB_CACHE_KEY_RECORDS);
    if (Array.isArray(fromIdb) && fromIdb.length > 0) {
      return fromIdb;
    }
  } catch {}
  return getCachedPengecekanSJList();
}

export async function clearPengecekanSJRecordsCache(): Promise<void> {
  memoryPengecekanCache = null;
  memoryPengecekanLastFetch = 0;
  try {
    localStorage.removeItem(CACHE_KEY_RECORDS);
    localStorage.removeItem(CACHE_KEY_LEGACY);
  } catch {}
  try {
    await setLocalDbMeta(IDB_CACHE_KEY_RECORDS, null);
    await setLocalDbMeta(IDB_WATERMARK_KEY_RECORDS, null);
  } catch {}
}

function getMaxUpdatedAt(records: PengecekanSJRecord[]): string {
  let maxTs = '';
  for (const r of records) {
    const ts = String(r.updated_at || r.created_at || '');
    if (ts && (!maxTs || ts > maxTs)) maxTs = ts;
  }
  return maxTs;
}

export async function fetchPengecekanSJList(limit = 0, forceRefresh = false): Promise<PengecekanSJRecord[]> {
  if (limit > 0) {
    try {
      const onlineData = await fetchPengecekanSJFromSupabase(limit);
      if (onlineData && onlineData.length > 0) return onlineData;
    } catch (err) {
      console.warn('Error fetching pengecekan SJ list (limited):', err);
    }
    return getCachedPengecekanSJListAsync();
  }

  if (
    !forceRefresh &&
    memoryPengecekanCache &&
    memoryPengecekanCache.length > 0 &&
    Date.now() - memoryPengecekanLastFetch < PENGECEKAN_SWR_TTL_MS
  ) {
    return memoryPengecekanCache;
  }
  if (!forceRefresh && inflightPengecekanPromise) {
    return inflightPengecekanPromise;
  }

  const runFetch = async (): Promise<PengecekanSJRecord[]> => {
    const cachedList = await getCachedPengecekanSJListAsync();
    try {
      const remoteWm = await fetchSupabaseWatermark('pengecekan_sj', 'updated_at');
      const localWm = await getLocalDbMeta<{ maxUpdatedAt?: string; totalCount?: number }>(IDB_WATERMARK_KEY_RECORDS);

      if (
        !forceRefresh &&
        remoteWm &&
        localWm?.maxUpdatedAt &&
        cachedList.length > 0 &&
        remoteWm.totalCount >= 0
      ) {
        if (remoteWm.latestMarker === localWm.maxUpdatedAt && remoteWm.totalCount === localWm.totalCount) {
          memoryPengecekanCache = cachedList;
          memoryPengecekanLastFetch = Date.now();
          return cachedList;
        }

        if (remoteWm.totalCount >= (localWm.totalCount || 0)) {
          const deltaRaw = await supabaseFetchAllPages<any>(
            'pengecekan_sj',
            `select=${PENGECEKAN_SJ_COLUMNS}&updated_at=gt.${encodeURIComponent(localWm.maxUpdatedAt)}&order=updated_at.asc,id.asc`,
            10000,
            250,
            2
          );
          if (Array.isArray(deltaRaw) && deltaRaw.length > 0) {
            const deltaNormalized = normalizeRecords(deltaRaw);
            const mergedByKey = new Map<string, PengecekanSJRecord>();
            for (const rec of cachedList) {
              mergedByKey.set(`${rec.no_sj}|${rec.source}|${rec.destination}`, rec);
            }
            for (const rec of deltaNormalized) {
              mergedByKey.set(`${rec.no_sj}|${rec.source}|${rec.destination}`, rec);
            }
            const mergedList = Array.from(mergedByKey.values()).sort((a, b) =>
              String(b.created_at || b.tanggal_sj || '').localeCompare(String(a.created_at || a.tanggal_sj || ''))
            );
            memoryPengecekanCache = mergedList;
            memoryPengecekanLastFetch = Date.now();
            await persistPengecekanSJCache(mergedList);
            await setLocalDbMeta(IDB_WATERMARK_KEY_RECORDS, {
              maxUpdatedAt: remoteWm.latestMarker || getMaxUpdatedAt(mergedList),
              totalCount: remoteWm.totalCount,
            }).catch(() => {});
            return mergedList;
          }
          if (remoteWm.totalCount === localWm.totalCount) {
            memoryPengecekanCache = cachedList;
            memoryPengecekanLastFetch = Date.now();
            await setLocalDbMeta(IDB_WATERMARK_KEY_RECORDS, {
              maxUpdatedAt: remoteWm.latestMarker || localWm.maxUpdatedAt,
              totalCount: remoteWm.totalCount,
            }).catch(() => {});
            return cachedList;
          }
        }
      }

      const rawData = await supabaseFetchAllPages<any>(
        'pengecekan_sj',
        `select=${PENGECEKAN_SJ_COLUMNS}&order=created_at.desc,id.desc`,
        100000,
        250,
        4
      );
      const onlineData = normalizeRecords(rawData);
      if (onlineData && onlineData.length > 0) {
        memoryPengecekanCache = onlineData;
        memoryPengecekanLastFetch = Date.now();
        await persistPengecekanSJCache(onlineData);
        const maxWm = remoteWm?.latestMarker || getMaxUpdatedAt(onlineData);
        await setLocalDbMeta(IDB_WATERMARK_KEY_RECORDS, {
          maxUpdatedAt: maxWm,
          totalCount: Array.isArray(rawData) ? rawData.length : onlineData.length,
        }).catch(() => {});
        return onlineData;
      }
    } catch (err) {
      console.warn('Error fetching pengecekan SJ list:', err);
    }
    return cachedList;
  };

  inflightPengecekanPromise = runFetch().finally(() => {
    inflightPengecekanPromise = null;
  });
  return inflightPengecekanPromise;
}

export async function fetchTarikanMDLegacy(): Promise<any[]> {
  try {
    const data = await fetchWithDeltaSync<any>('tarikan_md');
    if (!data || data.length === 0) return [];
    
    const records = data.map(row => ({
      id: row.id,
      no_sj: String(row.no_sj || row.no_pesanan || row.id || ''),
      tanggal_sj: String(row.tanggal_sj || row.tanggal || row.created_at || ''),
      source: String(row.source || 'Gudang Pusat'),
      destination: String(row.destination || 'Outlet'),
      sku: String(row.sku || ''),
      nama_produk: String(row.nama_produk || row.nama_barang || row.nama || ''),
      qty_sj: Number(row.qty_sj || 0),
      qty_scan: Number(row.qty_scan || row.qty_terima || row.qty || 0),
      status: String(row.status || 'pending'),
      status_komparasi: String(row.status_komparasi || 'COCOK'),
      submitted_by: String(row.submitted_by || row.user || 'Petugas'),
      catatan: String(row.catatan || ''),
      created_at: String(row.created_at || ''),
      updated_at: String(row.updated_at || ''),
      sync_status: 'synced' as const,
    }));
    try { localStorage.setItem(CACHE_KEY_LEGACY, JSON.stringify(records)); } catch {}
    return records;
  } catch (err) {
    return [];
  }
}

export function buildPengecekanRecordFromDraft(
  draft: PengecekanSJDraft,
  options?: {
    status?: 'pending' | 'selesai';
    submittedBy?: string;
    productCatalog?: ProductItem[];
    createdAt?: string;
  }
): PengecekanSJRecord {
  const nowIso = options?.createdAt || new Date().toISOString();
  const cleanDate = normalizeDateToIso(draft.tanggal_sj);
  const submittedBy = options?.submittedBy || 'Petugas';
  const targetStatus: 'pending' | 'selesai' = options?.status || 'pending';
  const productCatalog = options?.productCatalog;

  const catalogMap = buildProductLookupMap(productCatalog);

  const regularRows: PengecekanSJItem[] = (draft.items || []).map((item) => {
    const cleanSku = (item.sku || '').trim().toUpperCase();
    const prod = catalogMap.get(cleanSku);
    const resolvedSize = resolveProductDisplaySize(
      cleanSku,
      item.size,
      prod?.s ? String(prod.s) : ((prod as any)?.size ? String((prod as any).size) : undefined)
    );
    const effectiveSize = resolvedSize && resolvedSize !== '-' ? resolvedSize : undefined;
    const baseName = resolveProductName(cleanSku, item.nama_produk, prod);
    const qtyScan = draft.scanQty?.[item.sku] ?? 0;
    const qtySj = Number(item.qty_sj || 0);
    const selisih = qtyScan - qtySj;
    const statusItem: 'COCOK' | 'KURANG' | 'LEBIH' =
      selisih === 0 ? 'COCOK' : selisih < 0 ? 'KURANG' : 'LEBIH';

    return {
      id: `${draft.no_sj}-${item.sku}`,
      no_sj: draft.no_sj,
      source: draft.source,
      destination: draft.destination,
      tanggal_sj: cleanDate,
      sku: item.sku,
      nama_produk: baseName,
      size: effectiveSize,
      category: item.category || '',
      qty_sj: qtySj,
      qty_scan: qtyScan,
      selisih,
      status_item: statusItem,
      status_sj: targetStatus,
      is_unexpected: false,
      submitted_by: submittedBy,
      created_at: nowIso,
      catatan: draft.catatan || '',
    };
  });

  const unexpectedRows: PengecekanSJItem[] = Object.entries(draft.unexpected || {}).map(
    ([sku, val]) => ({
      id: `${draft.no_sj}-${sku}-unexpected`,
      no_sj: draft.no_sj,
      source: draft.source,
      destination: draft.destination,
      tanggal_sj: cleanDate,
      sku,
      nama_produk: resolveProductName(sku, val.nama),
      size: resolveProductDisplaySize(sku, (val as any).size) || 'Default',
      category: val.category || 'Lebih',
      qty_sj: 0,
      qty_scan: val.qty,
      selisih: val.qty,
      status_item: 'LEBIH' as const,
      status_sj: targetStatus,
      is_unexpected: true,
      submitted_by: submittedBy,
      created_at: nowIso,
      catatan: 'Lebihan barang tidak ada di Surat Jalan',
    })
  );

  const allRows: PengecekanSJItem[] = [...regularRows, ...unexpectedRows];
  const totalQtySj = regularRows.reduce((s, r) => s + r.qty_sj, 0);
  const totalQtyTerima = allRows.reduce((s, r) => s + r.qty_scan, 0);
  const hasSelisih =
    regularRows.some((r) => r.selisih !== 0) || unexpectedRows.length > 0;

  return {
    id: draft.id,
    no_sj: draft.no_sj,
    source: draft.source,
    destination: draft.destination,
    tanggal_sj: cleanDate,
    tipe_import: draft.tipe_import,
    status: targetStatus,
    status_komparasi: hasSelisih ? 'SELISIH' : 'COCOK',
    total_qty_sj: totalQtySj,
    total_qty_terima: totalQtyTerima,
    total_sku: allRows.length,
    submitted_by: submittedBy,
    created_at: draft.created_at || nowIso,
    updated_at: nowIso,
    catatan: draft.catatan || '',
    items: allRows,
    items_json: JSON.stringify(allRows),
  };
}

export async function submitPengecekanSJ(payload: PengecekanSJRecord): Promise<{ success: boolean; message: string }> {
  try {
    await savePengecekanSJToSupabase(payload);
    return { success: true, message: 'Data berhasil disubmit ke database Supabase' };
  } catch (err: any) {
    const errorMsg = err?.message || String(err);
    console.warn('Gagal submitPengecekanSJ:', errorMsg);
    return { success: false, message: errorMsg };
  }
}

export function sanitizeSJDraft(draft: PengecekanSJDraft): { draft: PengecekanSJDraft; changed: boolean } {
  if (!draft) return { draft, changed: false };
  let changed = false;
  const newItems = (draft.items || []).map(it => {
    const clean = (it.sku || '').trim().toUpperCase();
    let name = it.nama_produk;
    let size = it.size;
    const resName = resolveProductName(clean, it.nama_produk);
    if (resName && resName !== it.nama_produk) {
      name = resName;
      changed = true;
    }
    if (size && !isRealSize(size)) {
      const fromSku = extractSizeFromSku(clean);
      size = (fromSku && fromSku !== '-') ? fromSku : 'Default';
      changed = true;
    }
    if (name !== it.nama_produk || size !== it.size) {
      return { ...it, nama_produk: name, size };
    }
    return it;
  });

  let newUnexpected = draft.unexpected;
  if (draft.unexpected) {
    let unexpChanged = false;
    const copy = { ...draft.unexpected };
    Object.entries(copy).forEach(([sku, val]) => {
      const clean = sku.trim().toUpperCase();
      let name = val.nama;
      let size = (val as any).size;
      const resName = resolveProductName(clean, val.nama);
      if (resName && resName !== val.nama) {
        name = resName;
        unexpChanged = true;
      }
      if (size && !isRealSize(size)) {
        const fromSku = extractSizeFromSku(clean);
        size = (fromSku && fromSku !== '-') ? fromSku : 'Default';
        unexpChanged = true;
      }
      if (name !== val.nama || size !== (val as any).size) {
        (copy as any)[sku] = { ...val, nama: name, size };
      }
    });
    if (unexpChanged) {
      newUnexpected = copy;
      changed = true;
    }
  }

  return {
    draft: changed ? { ...draft, items: newItems, unexpected: newUnexpected } : draft,
    changed,
  };
}

export function saveSJDrafts(drafts: PengecekanSJDraft[]): void {
  // Always persist to IndexedDB (safe from quota limits)
  saveSJDraftsToDb(drafts).catch(err => {
    console.warn('saveSJDraftsToDb error:', err);
  });
  // Also attempt localStorage for synchronous initial reads, safely handled by storage-override
  try {
    localStorage.setItem(CACHE_KEY_DRAFTS, JSON.stringify(drafts));
  } catch (err) {
    console.warn('saveSJDrafts localStorage fallback failed (data remains in IndexedDB):', err);
  }
}

export function loadSJDrafts(): PengecekanSJDraft[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY_DRAFTS) || '[]');
    if (Array.isArray(raw) && raw.length > 0) {
      let anyChanged = false;
      const sanitized = raw.map(d => {
        const res = sanitizeSJDraft(d);
        if (res.changed) anyChanged = true;
        return res.draft;
      });
      if (anyChanged) {
        saveSJDrafts(sanitized);
      }
      return sanitized;
    }
    return raw;
  } catch { return []; }
}

export async function loadSJDraftsAsync(): Promise<PengecekanSJDraft[]> {
  try {
    const fromDb = await loadSJDraftsFromDb();
    if (fromDb && fromDb.length > 0) {
      let anyChanged = false;
      const sanitized = fromDb.map(d => {
        const res = sanitizeSJDraft(d);
        if (res.changed) anyChanged = true;
        return res.draft;
      });
      if (anyChanged) {
        saveSJDrafts(sanitized);
      }
      return sanitized;
    }
  } catch (err) {
    console.warn('loadSJDraftsAsync IndexedDB error:', err);
  }
  return loadSJDrafts();
}

export function deleteSJDraft(idOrNoSj: string): void {
  const allDrafts = loadSJDrafts();
  const hasIdMatch = allDrafts.some(d => d.id === idOrNoSj);
  const remaining = hasIdMatch 
    ? allDrafts.filter(d => d.id !== idOrNoSj)
    : allDrafts.filter(d => d.no_sj !== idOrNoSj);
  
  saveSJDrafts(remaining);
  deleteSJDraftFromDb(idOrNoSj).catch(() => {});
}

export async function clearAllCaches() {
  memoryPengecekanCache = null;
  memoryPengecekanLastFetch = 0;
  localStorage.removeItem(CACHE_KEY_RECORDS);
  localStorage.removeItem(CACHE_KEY_LEGACY);
  localStorage.removeItem(CACHE_KEY_DRAFTS);
  localStorage.removeItem(CACHE_KEY_OFFLINE_QUEUE);
  try {
    await setLocalDbMeta(IDB_CACHE_KEY_RECORDS, null);
    await setLocalDbMeta(IDB_WATERMARK_KEY_RECORDS, null);
  } catch {}
}

export async function deleteTarikanMD(id: string, no_sj?: string): Promise<boolean> {
  return deletePengecekanSJFromSupabase(no_sj || id);
}

export async function saveTarikanMDLegacyToSupabase(record: any): Promise<boolean> {
  try {
    const payload = {
      no_sj: record.no_sj,
      tanggal_sj: record.tanggal_sj || new Date().toISOString().slice(0, 10),
      source: record.source,
      destination: record.destination,
      sku: record.sku,
      nama_barang: record.nama_barang,
      qty_sj: record.qty_sj,
      qty_terima: record.qty_terima,
      status: record.status,
      status_komparasi: record.status_komparasi,
      submitted_by: record.submitted_by,
      catatan: record.catatan,
      created_at: record.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    await supabaseFetch('tarikan_md', 'POST', [payload]);
    return true;
  } catch { return false; }
}
export function getPendingOfflinePengecekanSJ(): PengecekanSJRecord[] {
  try {
    return JSON.parse(localStorage.getItem('wms_offline_queue_pengecekan_sj') || '[]');
  } catch { return []; }
}

export async function syncPendingOfflinePengecekanSJ(): Promise<{ successCount: number; failCount: number }> {
  const pending = getPendingOfflinePengecekanSJ();
  if (pending.length === 0) return { successCount: 0, failCount: 0 };
  let successCount = 0;
  let failCount = 0;
  const remaining: PengecekanSJRecord[] = [];
  for (const record of pending) {
    try {
      const success = await savePengecekanSJToSupabase(record);
      if (success) {
        successCount++;
      } else {
        failCount++;
        remaining.push(record);
      }
    } catch {
      failCount++;
      remaining.push(record);
    }
  }
  if (remaining.length > 0) {
    localStorage.setItem('wms_offline_queue_pengecekan_sj', JSON.stringify(remaining));
  } else {
    localStorage.removeItem('wms_offline_queue_pengecekan_sj');
  }
  return { successCount, failCount };
}

export function exportPengecekanToCsv(
  records: PengecekanSJRecord[],
  filename: string,
  productCatalog?: ProductItem[]
): void {
  const esc = (v: unknown): string => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  let csv = 'No SJ,Tanggal SJ,Source,Destination,Status,Status Komparasi,SKU,Nama Barang,Size,Qty SJ,Qty Terima,Selisih,PIC\n';
  records.forEach(r => {
    (r.items || []).forEach(it => {
      const qtySj = Number(it.qty_sj || 0);
      const qtyScan = Number(it.qty_scan || 0);
      const selisih = qtyScan - qtySj;
      const lk = lookupProductBySku(it.sku, productCatalog, it.nama_produk, it.size);
      const resolvedName = lk.found
        ? lk.nama_produk
        : resolveProductName(it.sku, it.nama_produk);
      const resolvedSize = lk.found
        ? (lk.size || '-')
        : (isRealSize(it.size) && !isCorruptedColorCodeSize(it.sku, it.size) && it.size !== 'Default' ? it.size : '-');

      csv += [
        esc(r.no_sj),
        esc(r.tanggal_sj),
        esc(r.source),
        esc(r.destination),
        esc(r.status),
        esc(r.status_komparasi),
        esc(it.sku),
        `"${String(resolvedName || '').replace(/"/g, '""')}"`,
        esc(resolvedSize),
        qtySj,
        qtyScan,
        selisih,
        `"${String(r.submitted_by || '').replace(/"/g, '""')}"`,
      ].join(',') + '\n';
    });
  });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function submitTarikanMD(record: PengecekanSJRecord): Promise<{ success: boolean; offline?: boolean; message?: string }> {
  // Direct offline catch when network is offline
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    try {
      const offlineQueue = getPendingOfflinePengecekanSJ();
      const updatedQueue = [record, ...offlineQueue.filter(r => r.no_sj !== record.no_sj)];
      localStorage.setItem('wms_offline_queue_pengecekan_sj', JSON.stringify(updatedQueue));
      return { success: true, offline: true, message: 'Disimpan offline di perangkat (koneksi terputus)' };
    } catch {
      return { success: false, offline: true, message: 'Gagal menyimpan ke penyimpanan lokal perangkat' };
    }
  }

  try {
    const res = await submitPengecekanSJ(record);
    if (res.success) {
      return { success: true, offline: false, message: res.message };
    }
    // Jika gagal mengirim (misalnya network error atau server down), simpan ke antrean offline
    try {
      const offlineQueue = getPendingOfflinePengecekanSJ();
      const updatedQueue = [record, ...offlineQueue.filter(r => r.no_sj !== record.no_sj)];
      localStorage.setItem('wms_offline_queue_pengecekan_sj', JSON.stringify(updatedQueue));
      return { success: true, offline: true, message: 'Disimpan offline di perangkat (server offline)' };
    } catch {
      return { success: false, offline: false, message: res.message };
    }
  } catch (err: any) {
    // Tangani exception jaringan dengan fallback ke antrean offline
    try {
      const offlineQueue = getPendingOfflinePengecekanSJ();
      const updatedQueue = [record, ...offlineQueue.filter(r => r.no_sj !== record.no_sj)];
      localStorage.setItem('wms_offline_queue_pengecekan_sj', JSON.stringify(updatedQueue));
      return { success: true, offline: true, message: 'Disimpan offline di perangkat (koneksi terputus)' };
    } catch {
      return { success: false, offline: false, message: err?.message || 'Gagal submit pengecekan' };
    }
  }
}

export async function fetchTarikanMDRecords(limit = 0, forceRefresh = false): Promise<PengecekanSJRecord[]> {
  return fetchPengecekanSJList(limit, forceRefresh);
}
