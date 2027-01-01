/**
 * =============================================================================
 * STORE SERVICES HUB SERVICE (4 Fitur Layanan Tambahan Halaman Store)
 * =============================================================================
 * 1. Request Barcode Pengganti (`store_barcode_requests`)
 * 2. Pengecekan Surat Jalan Store Private (`store_sj_checks`)
 * 3. Buying Staff + Email HRD/Finance/MD (`store_buying_staff_requests`)
 * 4. Request Produk ke Store (`store_product_requests`)
 * 5. Konfigurasi Email Buying Staff (`store_services_settings`)
 *
 * Arsitektur Hemat Egress (Zero-Tolerance Egress Compliant):
 * - Database Utama: Supabase B (vxongwtxmhjixhzeoidp) agar beban transaksi
 *   Layanan Store terpisah dari Supabase A (inti stok & picking).
 * - Fallback Otomatis Zero-Downtime: jika tabel SQL Supabase B belum dijalankan,
 *   otomatis menyimpan di `wms_system_docs` (`wms_store_services_*_v1`) dengan
 *   Watermark Gate `updated_at` (~150B) + SWR 60s + in-flight dedup + IndexedDB.
 * - Foto Dokumentasi SJ Store: kompresi kualitas sedang (1440px, q=0.78 agar teks
 *   tetap terbaca jelas) lalu diunggah ke Google Drive via GAS (0 byte di Supabase).
 * - Komunikasi: Direct Live Chat 1-on-1 ke `@warehouse` (bukan grup MS/Alter)
 *   sehingga privasi antar-store terjaga penuh.
 */

import * as XLSX from 'xlsx';
import { ProductItem, UserSession } from '../types';
import {
  fetchSupabaseWatermark,
  getSystemDocs,
  saveSystemDoc,
  supabaseFetch,
} from './supabase';
import {
  fulfilmentSupabaseFetch,
  fetchFulfilmentWatermark,
  isFulfilmentMissingTableError,
} from './onlineFulfilmentService';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { getFullStoreName, isSameStore } from './gasManualShipment';
import { getStoreCode } from '../utils/transactionGenerator';
import { lookupProductBySku } from '../utils/productLookup';
import {
  extractCleanSizeToken,
  isRealSize,
  resolveProductDisplaySize,
  resolveProductName,
} from '../utils/sortUtils';
import { normalizeDateToIso } from './gasTarikanMD';
import { liveChatManager, ChatContextTag } from './liveChatService';
import { getFormalStoreBrandName, sendEmailViaGas } from './emailService';
import { addNotificationToHub } from './notificationHubService';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

export type StoreServiceCollectionKey =
  | 'barcode'
  | 'cek_sj'
  | 'buying_staff'
  | 'request_produk';

export type StoreServiceSubTab = StoreServiceCollectionKey | 'label_paket';

export type BarcodeRequestStatus =
  | 'pending'
  | 'printed'
  | 'shipped'
  | 'completed'
  | 'cancelled';

export interface StoreBarcodeRequestItem {
  id: string;
  sku: string;
  nama_produk: string;
  size: string;
  price: string;
  qty: number;
}

export interface StoreBarcodeRequestRecord {
  id: string;
  request_no: string;
  store_name: string;
  store_code: string;
  pic_store: string;
  created_by_username: string;
  status: BarcodeRequestStatus;
  notes: string;
  items: StoreBarcodeRequestItem[];
  total_sku: number;
  total_qty: number;
  printed_by?: string;
  printed_at?: string;
  shipping_schedule_date?: string;
  shipping_note?: string;
  shipped_at?: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
}

export type StoreSjCheckStatus = 'draft' | 'selesai' | 'dilaporkan';

export interface StoreSjCheckItem {
  sku: string;
  nama_produk: string;
  size?: string;
  category?: string;
  qty_sj: number;
  qty_fisik: number;
  is_extra?: boolean;
  note?: string;
}

export interface StoreSjCheckRecord {
  id: string;
  no_sj: string;
  tanggal_sj: string;
  store_name: string;
  store_code: string;
  source_name: string;
  destination_name: string;
  pic_store: string;
  created_by_username: string;
  status: StoreSjCheckStatus;
  file_name: string;
  items: StoreSjCheckItem[];
  photo_urls: string[];
  total_qty_sj: number;
  total_qty_fisik: number;
  total_kurang: number;
  total_lebih: number;
  notes: string;
  shared_chat_at?: string;
  created_at: string;
  updated_at: string;
}

export type BuyingStaffStatus =
  | 'submitted'
  | 'emailed'
  | 'approved'
  | 'completed'
  | 'rejected';

export interface BuyingStaffItem {
  id: string;
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  price: number;
  fulfillment: string; // 'Gudang Pusat (Warehouse)' atau nama store tertentu
  note?: string;
}

export interface BuyingStaffRecord {
  id: string;
  request_no: string;
  store_name: string;
  store_code: string;
  pic_pengaju: string;
  nama_karyawan: string;
  nik_karyawan: string;
  divisi_karyawan: string;
  no_telp_karyawan: string;
  metode_bayar: string;
  no_sj_to_wh: string;
  items: BuyingStaffItem[];
  total_qty: number;
  total_nominal: number;
  status: BuyingStaffStatus;
  notes: string;
  email_status: 'pending' | 'sent' | 'failed' | 'skipped';
  email_recipients: string[];
  email_sent_at?: string;
  email_error?: string;
  processed_by?: string;
  processed_at?: string;
  created_by_username: string;
  created_at: string;
  updated_at: string;
}

export interface BuyingStaffEmailConfig {
  hrd_emails: string[];
  finance_emails: string[];
  md_emails: string[];
  warehouse_cc_emails: string[];
  auto_send_on_submit: boolean;
  subject_prefix: string;
  updated_by?: string;
  updated_at?: string;
}

export type StoreProductDeliveryOption = 'kurir_internal' | 'instan_sameday';
export type StoreProductCoordinationStatus =
  | 'not_required'
  | 'waiting_wh_confirm'
  | 'stock_confirmed'
  | 'stock_sold';
export type StoreProductRequestStatus =
  | 'submitted'
  | 'coordinated'
  | 'scheduled'
  | 'shipped'
  | 'completed'
  | 'cancelled';

export interface StoreProductRequestItem {
  id: string;
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  wh_stock_ref?: number;
  note?: string;
}

export interface StoreProductRequestRecord {
  id: string;
  request_no: string;
  store_name: string;
  store_code: string;
  pic_store: string;
  created_by_username: string;
  delivery_option: StoreProductDeliveryOption;
  coordination_status: StoreProductCoordinationStatus;
  coordination_note: string;
  coordination_confirmed_by?: string;
  coordination_confirmed_at?: string;
  instant_courier_note: string;
  shipping_schedule_date?: string;
  purpose: string;
  notes: string;
  items: StoreProductRequestItem[];
  total_sku: number;
  total_qty: number;
  status: StoreProductRequestStatus;
  processed_by?: string;
  processed_at?: string;
  created_at: string;
  updated_at: string;
}

export const DEFAULT_BUYING_STAFF_EMAIL_CONFIG: BuyingStaffEmailConfig = {
  hrd_emails: [],
  finance_emails: [],
  md_emails: [],
  warehouse_cc_emails: ['chocochips.warehouse2@gmail.com'],
  auto_send_on_submit: true,
  subject_prefix: '[Buying Staff]',
};

// =============================================================================
// GENERIC DUAL-STORAGE REPOSITORY (SUPABASE B + FALLBACK WMS_SYSTEM_DOCS)
// WITH WATERMARK GATE (~150B) + SWR 60s + INDEXEDDB + IN-FLIGHT DEDUP
// =============================================================================

const SWR_TTL_MS = 60_000;
const MAX_DOC_FALLBACK_RECORDS = 400;

interface CollectionSpec {
  table: string;
  docKey: string;
  idbKey: string;
}

const COLLECTIONS: Record<StoreServiceCollectionKey, CollectionSpec> = {
  barcode: {
    table: 'store_barcode_requests',
    docKey: 'wms_store_barcode_requests_v1',
    idbKey: 'wms_idb_store_barcode_requests_v1',
  },
  cek_sj: {
    table: 'store_sj_checks',
    docKey: 'wms_store_sj_checks_v1',
    idbKey: 'wms_idb_store_sj_checks_v1',
  },
  buying_staff: {
    table: 'store_buying_staff_requests',
    docKey: 'wms_store_buying_staff_v1',
    idbKey: 'wms_idb_store_buying_staff_v1',
  },
  request_produk: {
    table: 'store_product_requests',
    docKey: 'wms_store_product_requests_v1',
    idbKey: 'wms_idb_store_product_requests_v1',
  },
};

const SETTINGS_SPEC: CollectionSpec = {
  table: 'store_services_settings',
  docKey: 'wms_store_services_buying_email_cfg_v1',
  idbKey: 'wms_idb_store_services_buying_email_cfg_v1',
};

interface CachedListEnvelope<T> {
  items: T[];
  storageMode: 'supabase_b' | 'system_docs';
  watermark: string;
  count: number;
  fetchedAt: number;
}

const listCacheMap = new Map<string, CachedListEnvelope<any>>();
const inflightListMap = new Map<string, Promise<any[]>>();
const MISSING_SB_TABLES_LS_KEY = 'wms_store_services_sb_missing_v1';
const MISSING_SB_TABLES_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam agar tidak spam 404 ke Supabase B

function loadPersistedMissingTables(): Set<string> {
  const result = new Set<string>();
  if (typeof window === 'undefined') return result;
  try {
    const raw = window.localStorage.getItem(MISSING_SB_TABLES_LS_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw) as Record<string, number>;
    const now = Date.now();
    for (const [tbl, ts] of Object.entries(parsed || {})) {
      if (typeof ts === 'number' && now - ts < MISSING_SB_TABLES_TTL_MS) {
        result.add(tbl);
      }
    }
  } catch {}
  return result;
}

const missingTableSet = loadPersistedMissingTables();

function markMissingSupabaseBTable(table: string): void {
  missingTableSet.add(table);
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(MISSING_SB_TABLES_LS_KEY);
    const parsed: Record<string, number> = raw ? JSON.parse(raw) : {};
    parsed[table] = Date.now();
    window.localStorage.setItem(MISSING_SB_TABLES_LS_KEY, JSON.stringify(parsed));
  } catch {}
}

function sortByCreatedDesc<T extends { created_at?: string; updated_at?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const ta = new Date(a.created_at || a.updated_at || 0).getTime() || 0;
    const tb = new Date(b.created_at || b.updated_at || 0).getTime() || 0;
    return tb - ta;
  });
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function fetchCollectionRecords<T extends { id: string; created_at?: string; updated_at?: string }>(
  key: StoreServiceCollectionKey,
  forceRefresh = false
): Promise<{ items: T[]; storageMode: 'supabase_b' | 'system_docs' }> {
  const spec = COLLECTIONS[key];
  const now = Date.now();

  if (!forceRefresh) {
    const mem = listCacheMap.get(key) as CachedListEnvelope<T> | undefined;
    if (mem && now - mem.fetchedAt < SWR_TTL_MS) {
      return { items: mem.items, storageMode: mem.storageMode };
    }
  }

  const inflight = inflightListMap.get(key);
  if (inflight && !forceRefresh) {
    const items = await inflight;
    const mem = listCacheMap.get(key);
    return { items, storageMode: mem?.storageMode || 'supabase_b' };
  }

  const run = (async (): Promise<T[]> => {
    // 1. Load IndexedDB baseline (0-byte)
    let idbEnvelope: { items: T[]; watermark: string; count: number; storageMode: 'supabase_b' | 'system_docs' } | null = null;
    try {
      const raw = await getLocalDbMeta<any>(spec.idbKey);
      if (raw && Array.isArray(raw.items)) {
        idbEnvelope = {
          items: raw.items,
          watermark: String(raw.watermark || ''),
          count: Number(raw.count) || raw.items.length,
          storageMode: raw.storageMode === 'system_docs' ? 'system_docs' : 'supabase_b',
        };
      }
    } catch {}

    // Short-circuit immediately when offline (0ms, 0 network errors)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineItems = idbEnvelope?.items || [];
      listCacheMap.set(key, {
        items: offlineItems,
        storageMode: idbEnvelope?.storageMode || 'system_docs',
        watermark: idbEnvelope?.watermark || '',
        count: offlineItems.length,
        fetchedAt: Date.now(),
      });
      return offlineItems;
    }

    // 2. Try Supabase B primary table (unless already known missing in this session)
    if (!missingTableSet.has(spec.table)) {
      try {
        const wm = await fetchFulfilmentWatermark(spec.table, 'updated_at');
        if (
          !forceRefresh &&
          wm &&
          idbEnvelope &&
          idbEnvelope.storageMode === 'supabase_b' &&
          wm.totalCount >= 0 &&
          wm.totalCount === idbEnvelope.count &&
          wm.latestMarker === idbEnvelope.watermark
        ) {
          listCacheMap.set(key, {
            items: idbEnvelope.items,
            storageMode: 'supabase_b',
            watermark: wm.latestMarker,
            count: wm.totalCount,
            fetchedAt: Date.now(),
          });
          return idbEnvelope.items;
        }

        const rows = await fulfilmentSupabaseFetch<T[]>(
          spec.table,
          'GET',
          null,
          'select=*&order=created_at.desc&limit=350'
        );
        const normalized = sortByCreatedDesc(Array.isArray(rows) ? rows : []);
        const latestWm = wm?.latestMarker || normalized[0]?.updated_at || new Date().toISOString();
        const totalCount = wm && wm.totalCount >= 0 ? wm.totalCount : normalized.length;

        listCacheMap.set(key, {
          items: normalized,
          storageMode: 'supabase_b',
          watermark: latestWm,
          count: totalCount,
          fetchedAt: Date.now(),
        });
        await setLocalDbMeta(spec.idbKey, {
          items: normalized,
          watermark: latestWm,
          count: totalCount,
          storageMode: 'supabase_b',
        }).catch(() => {});
        return normalized;
      } catch (err) {
        if (isFulfilmentMissingTableError(err)) {
          markMissingSupabaseBTable(spec.table);
        } else {
          console.warn(`[StoreServices] Supabase B ${spec.table} fallback ke system_docs:`, err);
        }
      }
    }

    // 3. Fallback ke `wms_system_docs` dengan Watermark Gate ~150B
    try {
      const wmDoc = await fetchSupabaseWatermark(
        'wms_system_docs',
        'updated_at',
        `section_id=eq.${encodeURIComponent(spec.docKey)}`
      );
      // Jika belum ada dokumen sama sekali di wms_system_docs (totalCount === 0), hemat 1 GET request penuh
      if (wmDoc && wmDoc.totalCount === 0) {
        listCacheMap.set(key, {
          items: [],
          storageMode: 'system_docs',
          watermark: '',
          count: 0,
          fetchedAt: Date.now(),
        });
        await setLocalDbMeta(spec.idbKey, {
          items: [],
          watermark: '',
          count: 0,
          storageMode: 'system_docs',
        }).catch(() => {});
        return [];
      }
      if (
        !forceRefresh &&
        wmDoc &&
        idbEnvelope &&
        idbEnvelope.storageMode === 'system_docs' &&
        wmDoc.latestMarker &&
        wmDoc.latestMarker === idbEnvelope.watermark
      ) {
        listCacheMap.set(key, {
          items: idbEnvelope.items,
          storageMode: 'system_docs',
          watermark: wmDoc.latestMarker,
          count: idbEnvelope.items.length,
          fetchedAt: Date.now(),
        });
        return idbEnvelope.items;
      }

      const docs = await getSystemDocs(spec.docKey, true);
      const doc = Array.isArray(docs) ? docs[0] : undefined;
      const items = sortByCreatedDesc(parseJsonArray<T>(doc?.content));
      const latestWm = wmDoc?.latestMarker || doc?.updated_at || new Date().toISOString();

      listCacheMap.set(key, {
        items,
        storageMode: 'system_docs',
        watermark: latestWm,
        count: items.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(spec.idbKey, {
        items,
        watermark: latestWm,
        count: items.length,
        storageMode: 'system_docs',
      }).catch(() => {});
      return items;
    } catch (err) {
      console.warn(`[StoreServices] Fallback system_docs ${spec.docKey} gagal:`, err);
      return idbEnvelope?.items || [];
    }
  })();

  inflightListMap.set(key, run);
  try {
    const items = await run;
    const mem = listCacheMap.get(key);
    return { items, storageMode: mem?.storageMode || 'system_docs' };
  } finally {
    if (inflightListMap.get(key) === run) {
      inflightListMap.delete(key);
    }
  }
}

async function readSystemDocListStrict<T>(docKey: string): Promise<T[]> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('OFFLINE_NETWORK_UNAVAILABLE');
  }
  const rows = await supabaseFetch<Array<{ section_id?: string; content?: string }>>(
    'wms_system_docs',
    'GET',
    null,
    `select=section_id,content,updated_at&section_id=eq.${encodeURIComponent(docKey)}&limit=1`
  );
  if (!Array.isArray(rows)) {
    throw new Error('OFFLINE_NETWORK_UNAVAILABLE');
  }
  return parseJsonArray<T>(rows[0]?.content);
}

async function upsertCollectionRecord<T extends { id: string; created_at?: string; updated_at?: string }>(
  key: StoreServiceCollectionKey,
  record: T
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('OFFLINE_NETWORK_UNAVAILABLE');
  }

  const spec = COLLECTIONS[key];
  const nowIso = new Date().toISOString();
  const payload: T = {
    ...record,
    created_at: record.created_at || nowIso,
    updated_at: nowIso,
  };

  let savedToSupabaseB = false;
  if (!missingTableSet.has(spec.table)) {
    try {
      await fulfilmentSupabaseFetch(
        spec.table,
        'POST',
        [payload],
        'on_conflict=id',
        false
      );
      savedToSupabaseB = true;
    } catch (err) {
      if (isFulfilmentMissingTableError(err)) {
        markMissingSupabaseBTable(spec.table);
      } else {
        console.warn(`[StoreServices] Upsert Supabase B ${spec.table} fallback ke system_docs:`, err);
      }
    }
  }

  if (!savedToSupabaseB) {
    // Hemat egress + ANTI-DATA-LOSS: cek watermark (~150B), bila ragu/gagal WAJIB baca strict (throw jika gagal, jangan pernah fallback ke [])
    const cached = listCacheMap.get(key) as CachedListEnvelope<T> | undefined;
    let existing: T[];
    const wmDoc = await fetchSupabaseWatermark(
      'wms_system_docs',
      'updated_at',
      `section_id=eq.${encodeURIComponent(spec.docKey)}`
    ).catch(() => null);

    if (wmDoc && wmDoc.totalCount === 0) {
      existing = [];
    } else if (
      cached &&
      cached.storageMode === 'system_docs' &&
      wmDoc &&
      wmDoc.latestMarker &&
      wmDoc.latestMarker === cached.watermark
    ) {
      existing = cached.items;
    } else {
      existing = await readSystemDocListStrict<T>(spec.docKey);
    }

    const filtered = existing.filter((r) => r.id !== payload.id);
    const nextList = sortByCreatedDesc([payload, ...filtered]).slice(0, MAX_DOC_FALLBACK_RECORDS);
    const actor = String(
      (payload as any).created_by_username ||
        (payload as any).processed_by ||
        (payload as any).printed_by ||
        (payload as any).pic_store ||
        'store_service'
    ).trim();
    await saveSystemDoc({
      section_id: spec.docKey,
      content: JSON.stringify(nextList),
      updated_by: actor,
      updated_at: nowIso,
    });
    listCacheMap.set(key, {
      items: nextList,
      storageMode: 'system_docs',
      watermark: nowIso,
      count: nextList.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(spec.idbKey, {
      items: nextList,
      watermark: nowIso,
      count: nextList.length,
      storageMode: 'system_docs',
    }).catch(() => {});
    return payload;
  }

  // Update memory & IDB cache optimistically after Supabase B upsert
  const prev = listCacheMap.get(key)?.items || [];
  const nextList = sortByCreatedDesc([
    payload,
    ...prev.filter((r: T) => r.id !== payload.id),
  ]);
  listCacheMap.set(key, {
    items: nextList,
    storageMode: 'supabase_b',
    watermark: nowIso,
    count: nextList.length,
    fetchedAt: Date.now(),
  });
  await setLocalDbMeta(spec.idbKey, {
    items: nextList,
    watermark: nowIso,
    count: nextList.length,
    storageMode: 'supabase_b',
  }).catch(() => {});
  return payload;
}

async function deleteCollectionRecord<T extends { id: string }>(
  key: StoreServiceCollectionKey,
  id: string
): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('OFFLINE_NETWORK_UNAVAILABLE');
  }

  const spec = COLLECTIONS[key];
  const nowIso = new Date().toISOString();

  let deletedFromSupabaseB = false;
  if (!missingTableSet.has(spec.table)) {
    try {
      await fulfilmentSupabaseFetch(
        spec.table,
        'DELETE',
        null,
        `id=eq.${encodeURIComponent(id)}`,
        false
      );
      deletedFromSupabaseB = true;
    } catch (err) {
      if (isFulfilmentMissingTableError(err)) {
        markMissingSupabaseBTable(spec.table);
      } else {
        console.warn(`[StoreServices] Delete Supabase B ${spec.table} fallback:`, err);
      }
    }
  }

  if (!deletedFromSupabaseB) {
    const cached = listCacheMap.get(key) as CachedListEnvelope<T> | undefined;
    let existing: T[];
    const wmDoc = await fetchSupabaseWatermark(
      'wms_system_docs',
      'updated_at',
      `section_id=eq.${encodeURIComponent(spec.docKey)}`
    ).catch(() => null);

    if (wmDoc && wmDoc.totalCount === 0) {
      existing = [];
    } else if (
      cached &&
      cached.storageMode === 'system_docs' &&
      wmDoc &&
      wmDoc.latestMarker &&
      wmDoc.latestMarker === cached.watermark
    ) {
      existing = cached.items;
    } else {
      existing = await readSystemDocListStrict<T>(spec.docKey);
    }

    const nextList = existing.filter((r) => r.id !== id);
    await saveSystemDoc({
      section_id: spec.docKey,
      content: JSON.stringify(nextList),
      updated_by: 'store_service',
      updated_at: nowIso,
    });
    listCacheMap.set(key, {
      items: nextList,
      storageMode: 'system_docs',
      watermark: nowIso,
      count: nextList.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(spec.idbKey, {
      items: nextList,
      watermark: nowIso,
      count: nextList.length,
      storageMode: 'system_docs',
    }).catch(() => {});
    return;
  }

  const prev = listCacheMap.get(key)?.items || [];
  const nextList = prev.filter((r: T) => r.id !== id);
  listCacheMap.set(key, {
    items: nextList,
    storageMode: 'supabase_b',
    watermark: nowIso,
    count: nextList.length,
    fetchedAt: Date.now(),
  });
  await setLocalDbMeta(spec.idbKey, {
    items: nextList,
    watermark: nowIso,
    count: nextList.length,
    storageMode: 'supabase_b',
  }).catch(() => {});
}

export function invalidateStoreServicesCache(key?: StoreServiceCollectionKey): void {
  if (key) {
    listCacheMap.delete(key);
  } else {
    listCacheMap.clear();
  }
}

// =============================================================================
// HELPERS: TICKET NUMBER, PRIVACY SCOPE & DIRECT LIVE CHAT KE @WAREHOUSE
// =============================================================================

export function generateStoreServiceTicketNo(prefix: 'BRC' | 'BUY' | 'RQS'): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${yy}${mm}${dd}-${rand}`;
}

export function doesRecordBelongToStoreSession(
  record: { store_name?: string; store_code?: string; created_by_username?: string },
  session: UserSession | null,
  assignedStoreName: string
): boolean {
  if (!session) return false;
  const me = String(session.username || '').trim().toLowerCase();
  const creator = String(record.created_by_username || '').trim().toLowerCase();
  if (me && creator && me === creator) return true;

  const recStore = getFullStoreName(record.store_name || record.store_code || '');
  const myStore = getFullStoreName(assignedStoreName || session.store_name || session.store_code || '');
  if (recStore && myStore && isSameStore(recStore, myStore)) return true;

  const recCode = String(record.store_code || getStoreCode(recStore)).trim().toUpperCase();
  const myCode = String(session.store_code || getStoreCode(myStore)).trim().toUpperCase();
  if (recCode && myCode && recCode === myCode) return true;

  return false;
}

/**
 * Kirim pesan Live Chat langsung (1-on-1 Direct Message) ke akun `@warehouse`
 * (atau dari `@warehouse` ke akun Store terkait). TIDAK membuat grup baru.
 */
export async function sendDirectChatToWarehouse(params: {
  session: UserSession | null;
  text: string;
  attachmentUrl?: string;
  contextTags?: ChatContextTag[];
  targetUsernameOverride?: string;
  targetDisplayNameOverride?: string;
  openChatPanel?: boolean;
}): Promise<{ success: boolean; roomId?: string; error?: string }> {
  const { session, text, attachmentUrl, contextTags, targetUsernameOverride, targetDisplayNameOverride } = params;
  if (!session?.username) {
    return { success: false, error: 'Sesi login tidak ditemukan.' };
  }

  const me = session.username.trim().toLowerCase();
  let targetUsername = (targetUsernameOverride || 'warehouse').trim().toLowerCase();
  let targetName = (targetDisplayNameOverride || 'Warehouse Pusat').trim();
  let targetRole = targetUsername === 'warehouse' ? 'Superadmin' : 'Store';

  // Cegah self-DM apabila pengirim memang akun warehouse
  if (me === targetUsername) {
    return {
      success: false,
      error: 'Anda sedang login sebagai akun tujuan. Buka Live Chat untuk membalas langsung ke akun Store terkait.',
    };
  }

  try {
    const room = await liveChatManager.openOrCreateDirectRoom({
      username: targetUsername,
      name: targetName,
      role: targetRole,
    });
    if (!room) {
      return { success: false, error: 'Gagal membuka ruang Live Chat langsung.' };
    }

    const res = await liveChatManager.sendMessage({
      roomId: room.id,
      text,
      attachmentUrl: attachmentUrl && !attachmentUrl.startsWith('data:') ? attachmentUrl : undefined,
      contextTags,
    });
    if (!res.success) {
      return { success: false, error: res.error || 'Gagal mengirim pesan Live Chat.' };
    }

    if (params.openChatPanel && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('wms_open_live_chat_room', {
          detail: { roomId: room.id, roomName: room.name },
        })
      );
    }

    return { success: true, roomId: room.id };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Gagal menghubungi Live Chat.' };
  }
}

export function resolveStoreUsernameHint(storeNameOrCode?: string): string {
  const raw = String(storeNameOrCode || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower.includes('bazaar living world')) return 'chocoblws';
  if (lower.includes('bazaar pakuwon')) return 'chocobpms';
  if (lower.includes('la vela')) return 'chocolvt';
  if (lower.includes('living world')) return 'chocolwt';
  if (lower.includes('panakkukang')) return 'chocopnk';
  if (lower.includes('emporium pluit')) return 'chocoepm';
  if (lower.includes('puri indah')) return 'chocopim';

  const code = getStoreCode(raw).trim().toLowerCase();
  if (!code) return '';
  if (code === 'lvt' || code === 'lvl') return 'chocolvt';
  if (code === 'lws' || code === 'lwt') return 'chocolwt';
  if (code === 'blws') return 'chocoblws';
  if (code === 'bpms') return 'chocobpms';
  if (code === 'pnk') return 'chocopnk';
  return `choco${code}`;
}

export function notifyStoreServiceEvent(params: {
  title: string;
  body: string;
  tag: string;
}): void {
  try {
    addNotificationToHub({
      title: params.title,
      body: params.body,
      category: 'pesanan',
      target: {
        page: 'pesanan_saya',
        subTab: 'manual_shipment',
        manualSubTab: 'store_services',
        tag: params.tag,
      },
    });
  } catch {}
}

// =============================================================================
// 1. BARCODE REQUEST API
// =============================================================================

export async function fetchStoreBarcodeRequests(forceRefresh = false) {
  return fetchCollectionRecords<StoreBarcodeRequestRecord>('barcode', forceRefresh);
}

export async function saveStoreBarcodeRequest(record: StoreBarcodeRequestRecord) {
  return upsertCollectionRecord<StoreBarcodeRequestRecord>('barcode', record);
}

export async function deleteStoreBarcodeRequest(id: string) {
  return deleteCollectionRecord<StoreBarcodeRequestRecord>('barcode', id);
}

// =============================================================================
// 2. STORE SJ CHECK API + CSV/EXCEL PARSER + FORMATTER SELISIH WA/CHAT
// =============================================================================

export async function fetchStoreSjChecks(forceRefresh = false) {
  return fetchCollectionRecords<StoreSjCheckRecord>('cek_sj', forceRefresh);
}

export async function saveStoreSjCheck(record: StoreSjCheckRecord) {
  return upsertCollectionRecord<StoreSjCheckRecord>('cek_sj', record);
}

export async function deleteStoreSjCheck(id: string) {
  return deleteCollectionRecord<StoreSjCheckRecord>('cek_sj', id);
}

// =============================================================================
// 2B. STORE SJ CHECK — DURABLE INDEXEDDB DRAFT & OFFLINE SYNC OUTBOX
// =============================================================================

export const STORE_SJ_OFFLINE_EVENT = 'wms_store_sj_offline_queue_updated';
const STORE_SJ_DRAFT_LS_PREFIX = 'wms_store_sj_draft_v1_';
const STORE_SJ_DRAFTS_IDB_KEY = 'wms_idb_store_sj_drafts_v1';
const STORE_SJ_OUTBOX_IDB_KEY = 'wms_idb_store_sj_outbox_v1';
const STORE_SJ_OUTBOX_IDS_LS_KEY = 'wms_store_sj_outbox_ids_v1';

export interface StoreSjLocalDraftEnvelope {
  record: StoreSjCheckRecord;
  savedAt: string;
}

let inflightStoreSjOutboxSync: Promise<{ synced: number; failed: number; remaining: number }> | null = null;

function dispatchStoreSjOfflineEvent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(STORE_SJ_OFFLINE_EVENT));
  } catch {}
}

function isLikelyOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const name = String((err as any)?.name || '');
  const msg = String((err as any)?.message || err || '').toLowerCase();
  if (name === 'AbortError' || name === 'TypeError') return true;
  return (
    msg.includes('offline_network_unavailable') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504')
  );
}

function writeOutboxIdsMirror(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (unique.length === 0) {
      window.localStorage.removeItem(STORE_SJ_OUTBOX_IDS_LS_KEY);
    } else {
      window.localStorage.setItem(STORE_SJ_OUTBOX_IDS_LS_KEY, JSON.stringify(unique));
    }
  } catch {}
}

export function getPendingStoreSjOfflineIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORE_SJ_OUTBOX_IDS_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
  } catch {
    return [];
  }
}

export function getPendingStoreSjOfflineCount(): number {
  return getPendingStoreSjOfflineIds().length;
}

export function getStoreSjLocalDraftSync(recordId: string): StoreSjLocalDraftEnvelope | null {
  if (typeof window === 'undefined' || !recordId) return null;
  try {
    const raw = window.localStorage.getItem(`${STORE_SJ_DRAFT_LS_PREFIX}${recordId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoreSjLocalDraftEnvelope;
    if (parsed && parsed.record && Array.isArray(parsed.record.items) && parsed.savedAt) {
      return parsed;
    }
  } catch {}
  return null;
}

function readAllLsDrafts(): Record<string, StoreSjLocalDraftEnvelope> {
  const result: Record<string, StoreSjLocalDraftEnvelope> = {};
  if (typeof window === 'undefined') return result;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(STORE_SJ_DRAFT_LS_PREFIX)) continue;
      const id = k.slice(STORE_SJ_DRAFT_LS_PREFIX.length);
      const env = getStoreSjLocalDraftSync(id);
      if (env) result[id] = env;
    }
  } catch {}
  return result;
}

export async function loadAllStoreSjLocalDraftsAsync(): Promise<Record<string, StoreSjLocalDraftEnvelope>> {
  const merged: Record<string, StoreSjLocalDraftEnvelope> = {};
  try {
    const idbRaw = await getLocalDbMeta<Record<string, StoreSjLocalDraftEnvelope>>(STORE_SJ_DRAFTS_IDB_KEY);
    if (idbRaw && typeof idbRaw === 'object') {
      for (const [id, env] of Object.entries(idbRaw)) {
        if (env && env.record && Array.isArray(env.record.items) && env.savedAt) {
          merged[id] = env;
        }
      }
    }
  } catch {}

  const lsDrafts = readAllLsDrafts();
  for (const [id, env] of Object.entries(lsDrafts)) {
    const existing = merged[id];
    const existingTs = existing?.savedAt ? new Date(existing.savedAt).getTime() : 0;
    const lsTs = env?.savedAt ? new Date(env.savedAt).getTime() : 0;
    if (!existing || lsTs > existingTs) {
      merged[id] = env;
    }
  }
  return merged;
}

export async function saveStoreSjLocalDraft(
  record: StoreSjCheckRecord
): Promise<{ persistedToIdb: boolean; persistedToLs: boolean }> {
  if (!record?.id) return { persistedToIdb: false, persistedToLs: false };
  const envelope: StoreSjLocalDraftEnvelope = {
    record,
    savedAt: new Date().toISOString(),
  };

  let persistedToLs = false;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${STORE_SJ_DRAFT_LS_PREFIX}${record.id}`, JSON.stringify(envelope));
      persistedToLs = true;
    } catch {
      // localStorage penuh (QuotaExceededError) — andalkan IndexedDB durable di bawah
    }
  }

  let persistedToIdb = false;
  try {
    const existing =
      (await getLocalDbMeta<Record<string, StoreSjLocalDraftEnvelope>>(STORE_SJ_DRAFTS_IDB_KEY)) || {};
    const nextMap = { ...existing, [record.id]: envelope };
    await setLocalDbMeta(STORE_SJ_DRAFTS_IDB_KEY, nextMap);
    persistedToIdb = true;
  } catch {}

  dispatchStoreSjOfflineEvent();
  return { persistedToIdb, persistedToLs };
}

export async function clearStoreSjLocalDraft(recordId: string): Promise<void> {
  if (!recordId) return;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(`${STORE_SJ_DRAFT_LS_PREFIX}${recordId}`);
    } catch {}
  }
  try {
    const existing =
      (await getLocalDbMeta<Record<string, StoreSjLocalDraftEnvelope>>(STORE_SJ_DRAFTS_IDB_KEY)) || {};
    if (existing && recordId in existing) {
      const nextMap = { ...existing };
      delete nextMap[recordId];
      await setLocalDbMeta(STORE_SJ_DRAFTS_IDB_KEY, nextMap);
    }
  } catch {}
  dispatchStoreSjOfflineEvent();
}

export async function getPendingStoreSjOfflineMapAsync(): Promise<Map<string, StoreSjCheckRecord>> {
  const map = new Map<string, StoreSjCheckRecord>();
  try {
    const rows = await getLocalDbMeta<StoreSjCheckRecord[]>(STORE_SJ_OUTBOX_IDB_KEY);
    if (Array.isArray(rows)) {
      for (const r of rows) {
        if (r && r.id) map.set(r.id, r);
      }
    }
  } catch {}
  writeOutboxIdsMirror(Array.from(map.keys()));
  return map;
}

export async function enqueueStoreSjOfflineSync(
  record: StoreSjCheckRecord
): Promise<StoreSjCheckRecord> {
  const nowIso = new Date().toISOString();
  const payload: StoreSjCheckRecord = {
    ...record,
    created_at: record.created_at || nowIso,
    updated_at: nowIso,
  };

  // 1. Simpan ke IndexedDB Outbox
  const existingMap = await getPendingStoreSjOfflineMapAsync();
  existingMap.set(payload.id, payload);
  const nextOutbox = sortByCreatedDesc(Array.from(existingMap.values()));
  await setLocalDbMeta(STORE_SJ_OUTBOX_IDB_KEY, nextOutbox);
  writeOutboxIdsMirror(nextOutbox.map((r) => r.id));

  // 2. Optimistically merge ke list cache & IndexedDB cache cek_sj (agar tetap tampil setelah refresh offline)
  const spec = COLLECTIONS.cek_sj;
  const cachedMem = listCacheMap.get('cek_sj') as CachedListEnvelope<StoreSjCheckRecord> | undefined;
  let baseList: StoreSjCheckRecord[] = cachedMem?.items || [];
  let storageMode: 'supabase_b' | 'system_docs' = cachedMem?.storageMode || 'system_docs';
  let watermark = cachedMem?.watermark || '';
  if (baseList.length === 0) {
    try {
      const rawIdb = await getLocalDbMeta<any>(spec.idbKey);
      if (rawIdb && Array.isArray(rawIdb.items)) {
        baseList = rawIdb.items;
        storageMode = rawIdb.storageMode === 'supabase_b' ? 'supabase_b' : 'system_docs';
        watermark = String(rawIdb.watermark || '');
      }
    } catch {}
  }
  const mergedList = sortByCreatedDesc([
    payload,
    ...baseList.filter((r) => r.id !== payload.id),
  ]);
  listCacheMap.set('cek_sj', {
    items: mergedList,
    storageMode,
    watermark,
    count: mergedList.length,
    fetchedAt: Date.now(),
  });
  await setLocalDbMeta(spec.idbKey, {
    items: mergedList,
    watermark,
    count: mergedList.length,
    storageMode,
  }).catch(() => {});

  // 3. Hapus draft sementara karena sudah resmi masuk antrean outbox
  await clearStoreSjLocalDraft(payload.id);
  dispatchStoreSjOfflineEvent();
  return payload;
}

export async function removeStoreSjFromOfflineOutbox(recordId: string): Promise<void> {
  if (!recordId) return;
  const existingMap = await getPendingStoreSjOfflineMapAsync();
  if (!existingMap.has(recordId)) return;
  existingMap.delete(recordId);
  const nextOutbox = sortByCreatedDesc(Array.from(existingMap.values()));
  await setLocalDbMeta(STORE_SJ_OUTBOX_IDB_KEY, nextOutbox);
  writeOutboxIdsMirror(nextOutbox.map((r) => r.id));
  dispatchStoreSjOfflineEvent();
}

export async function saveStoreSjCheckOfflineSafe(
  record: StoreSjCheckRecord
): Promise<{ record: StoreSjCheckRecord; mode: 'synced' | 'queued_offline'; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const queued = await enqueueStoreSjOfflineSync(record);
    return { record: queued, mode: 'queued_offline' };
  }

  try {
    const saved = await saveStoreSjCheck(record);
    await removeStoreSjFromOfflineOutbox(saved.id);
    await clearStoreSjLocalDraft(saved.id);
    return { record: saved, mode: 'synced' };
  } catch (err: any) {
    if (isLikelyOfflineOrNetworkError(err)) {
      const queued = await enqueueStoreSjOfflineSync(record);
      return {
        record: queued,
        mode: 'queued_offline',
        error: err?.message || 'Koneksi jaringan tidak tersedia',
      };
    }
    throw err;
  }
}

export async function syncPendingStoreSjOfflineOutbox(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> {
  if (inflightStoreSjOutboxSync) {
    return inflightStoreSjOutboxSync;
  }

  inflightStoreSjOutboxSync = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { synced: 0, failed: 0, remaining: getPendingStoreSjOfflineCount() };
    }

    const outboxMap = await getPendingStoreSjOfflineMapAsync();
    if (outboxMap.size === 0) {
      return { synced: 0, failed: 0, remaining: 0 };
    }

    let synced = 0;
    let failed = 0;
    const records = Array.from(outboxMap.values());

    for (const rec of records) {
      try {
        await saveStoreSjCheck(rec);
        outboxMap.delete(rec.id);
        await clearStoreSjLocalDraft(rec.id);
        synced += 1;
      } catch (err) {
        failed += 1;
        console.warn(`[StoreServices] Gagal sync offline SJ ${rec.no_sj}:`, err);
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          break;
        }
      }
    }

    const remainingList = sortByCreatedDesc(Array.from(outboxMap.values()));
    await setLocalDbMeta(STORE_SJ_OUTBOX_IDB_KEY, remainingList);
    writeOutboxIdsMirror(remainingList.map((r) => r.id));
    dispatchStoreSjOfflineEvent();

    return { synced, failed, remaining: remainingList.length };
  })();

  try {
    return await inflightStoreSjOutboxSync;
  } finally {
    inflightStoreSjOutboxSync = null;
  }
}

export async function fetchStoreSjChecksWithOfflineOverlay(forceRefresh = false): Promise<{
  items: StoreSjCheckRecord[];
  storageMode: 'supabase_b' | 'system_docs';
  pendingOutboxIds: Set<string>;
}> {
  const [{ items: serverItems, storageMode }, outboxMap] = await Promise.all([
    fetchStoreSjChecks(forceRefresh),
    getPendingStoreSjOfflineMapAsync(),
  ]);

  if (outboxMap.size === 0) {
    return { items: serverItems, storageMode, pendingOutboxIds: new Set<string>() };
  }

  const mergedMap = new Map<string, StoreSjCheckRecord>();
  for (const s of serverItems) {
    if (s && s.id) mergedMap.set(s.id, s);
  }
  for (const [id, queued] of outboxMap.entries()) {
    const existing = mergedMap.get(id);
    const serverTs = existing?.updated_at ? new Date(existing.updated_at).getTime() : 0;
    const queuedTs = queued?.updated_at ? new Date(queued.updated_at).getTime() : 0;
    if (!existing || queuedTs >= serverTs) {
      mergedMap.set(id, queued);
    }
  }

  return {
    items: sortByCreatedDesc(Array.from(mergedMap.values())),
    storageMode,
    pendingOutboxIds: new Set<string>(outboxMap.keys()),
  };
}

export interface ParsedStoreSjImportGroup {
  no_sj: string;
  tanggal_sj: string;
  source_name: string;
  destination_name: string;
  file_name: string;
  items: StoreSjCheckItem[];
}

function parseCsvLineRfc4180(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseRowsMatrixToStoreSjGroups(
  matrix: string[][],
  fileName: string,
  productCatalog: ProductItem[]
): ParsedStoreSjImportGroup[] {
  if (!matrix || matrix.length < 2) {
    throw new Error(`File ${fileName} kosong atau tidak memiliki baris data.`);
  }

  const headers = matrix[0].map((h) => String(h || '').replace(/"/g, '').trim().toLowerCase());
  const col = {
    date: headers.findIndex((h) => h === 'date' || h === 'tanggal' || h === 'tgl' || h === 'delivery date'),
    noSj: headers.findIndex(
      (h) =>
        h === 'number delivery' ||
        h === 'number_delivery' ||
        h === 'no sj' ||
        h === 'no_sj' ||
        h === 'nomor delivery' ||
        h === 'delivery number' ||
        h === 'no. sj' ||
        h === 'no_surat_jalan' ||
        h === 'surat jalan' ||
        h === 'delivery note'
    ),
    category: headers.findIndex((h) => h === 'category' || h === 'kategori'),
    product: headers.findIndex(
      (h) =>
        h === 'product' ||
        h === 'produk' ||
        h === 'nama produk' ||
        h === 'nama_produk' ||
        h === 'product name' ||
        h === 'item name' ||
        h === 'nama barang' ||
        h === 'nama_barang' ||
        h === 'nama item' ||
        h === 'description' ||
        h === 'deskripsi' ||
        h === 'item' ||
        h === 'name'
    ),
    variant: headers.findIndex(
      (h) =>
        h === 'variant' ||
        h === 'variasi' ||
        h === 'varian' ||
        h === 'size' ||
        h === 'warna' ||
        h === 'ukuran'
    ),
    code: headers.findIndex(
      (h) =>
        h === 'code' ||
        h === 'sku' ||
        h === 'item code' ||
        h === 'kode produk' ||
        h === 'barcode' ||
        h === 'kode barang'
    ),
    qty: headers.findIndex((h) => h === 'qty' || h === 'quantity' || h === 'jumlah' || h === 'qty sj'),
    source: headers.findIndex(
      (h) => h === 'source' || h === 'asal' || h === 'dari' || h === 'pengirim' || h === 'outlet asal'
    ),
    dest: headers.findIndex(
      (h) => h === 'destination' || h === 'tujuan' || h === 'ke' || h === 'penerima' || h === 'outlet tujuan'
    ),
  };

  if (col.code < 0) {
    throw new Error(`File ${fileName}: Kolom kode SKU/Code tidak ditemukan.`);
  }

  const catalogMap = new Map<string, ProductItem>();
  for (const p of productCatalog || []) {
    const k = String(p.k || (p as any).sku || '').toUpperCase().trim();
    if (k) catalogMap.set(k, p);
  }

  const groupMap = new Map<
    string,
    {
      no_sj: string;
      tanggal_sj: string;
      source_name: string;
      destination_name: string;
      skuMap: Map<string, StoreSjCheckItem>;
    }
  >();

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every((c) => !String(c || '').trim())) continue;
    const get = (idx: number) => (idx >= 0 ? String(row[idx] ?? '').replace(/"/g, '').trim() : '');

    const rawSku = get(col.code);
    if (!rawSku) continue;
    const cleanSku = rawSku.toUpperCase().trim();

    let rowNoSj = get(col.noSj);
    if (!rowNoSj) rowNoSj = fileName.replace(/\.[^/.]+$/, '').trim();
    const rowSource = get(col.source) || 'Gudang Pusat';
    const rowDest = get(col.dest) || 'Store';
    const rowDate = normalizeDateToIso(get(col.date));
    const qty = Math.max(0, parseInt(get(col.qty) || '0', 10) || 0);

    const rawProd = get(col.product);
    const rawVar = get(col.variant);
    const directItem = catalogMap.get(cleanSku);
    const lookupRes = !directItem ? lookupProductBySku(cleanSku, productCatalog) : undefined;
    const catProd: ProductItem | undefined = directItem || lookupRes?.masterItem;

    let nama = rawProd || rawVar || '';
    if (!nama || nama.toUpperCase() === cleanSku) {
      nama = String(
        catProd?.p || catProd?.n || (lookupRes?.found ? lookupRes.nama_produk : '') || rawSku
      ).trim();
    }
    nama = resolveProductName(cleanSku, nama, catProd);

    const masterSizeCandidate = catProd?.s
      ? String(catProd.s)
      : lookupRes?.found && lookupRes.size
      ? String(lookupRes.size)
      : undefined;
    const detectedSize =
      resolveProductDisplaySize(cleanSku, rawVar, masterSizeCandidate) ||
      (rawVar && isRealSize(rawVar) ? extractCleanSizeToken(rawVar) : '');
    const effectiveSize = detectedSize && detectedSize !== '-' ? detectedSize : '';
    const category =
      get(col.category) ||
      String(catProd?.category || catProd?.c || lookupRes?.category || '').trim();

    const groupKey = `${rowNoSj.toUpperCase()}___${rowSource.toUpperCase()}___${rowDest.toUpperCase()}`;
    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, {
        no_sj: rowNoSj,
        tanggal_sj: rowDate,
        source_name: rowSource,
        destination_name: rowDest,
        skuMap: new Map(),
      });
    }

    const grp = groupMap.get(groupKey)!;
    const existingItem = grp.skuMap.get(cleanSku);
    if (existingItem) {
      existingItem.qty_sj += qty;
    } else {
      grp.skuMap.set(cleanSku, {
        sku: cleanSku,
        nama_produk: nama,
        size: effectiveSize || undefined,
        category: category || undefined,
        qty_sj: qty,
        qty_fisik: 0,
      });
    }
  }

  return Array.from(groupMap.values()).map((g) => ({
    no_sj: g.no_sj,
    tanggal_sj: g.tanggal_sj,
    source_name: g.source_name,
    destination_name: g.destination_name,
    file_name: fileName,
    items: Array.from(g.skuMap.values()),
  }));
}

export async function parseStoreSjFile(
  file: File,
  productCatalog: ProductItem[]
): Promise<ParsedStoreSjImportGroup[]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
    const text = await file.text();
    const lines = text.trim().split(/\r?\n/);
    const matrix = lines.map((line) => parseCsvLineRfc4180(line));
    return parseRowsMatrixToStoreSjGroups(matrix, file.name, productCatalog);
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error(`Sheet tidak ditemukan di file ${file.name}.`);
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });
  const matrix = rawRows.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
  );
  return parseRowsMatrixToStoreSjGroups(matrix, file.name, productCatalog);
}

export function computeStoreSjTotals(items: StoreSjCheckItem[]) {
  let total_qty_sj = 0;
  let total_qty_fisik = 0;
  let total_kurang = 0;
  let total_lebih = 0;
  for (const it of items) {
    const sj = Number(it.qty_sj) || 0;
    const fisik = Number(it.qty_fisik) || 0;
    total_qty_sj += sj;
    total_qty_fisik += fisik;
    if (fisik < sj) total_kurang += sj - fisik;
    if (fisik > sj) total_lebih += fisik - sj;
  }
  return { total_qty_sj, total_qty_fisik, total_kurang, total_lebih };
}

export function buildStoreSjDiscrepancyMessage(record: StoreSjCheckRecord): string {
  const kurangItems = record.items.filter((it) => (Number(it.qty_fisik) || 0) < (Number(it.qty_sj) || 0));
  const lebihItems = record.items.filter((it) => (Number(it.qty_fisik) || 0) > (Number(it.qty_sj) || 0));
  const totals = computeStoreSjTotals(record.items);

  const lines: string[] = [
    `*PENGECEKAN SURAT JALAN STORE*`,
    `No. SJ : *${record.no_sj}*`,
    `Store : ${record.store_name}${record.pic_store ? ` (PIC: ${record.pic_store})` : ''}`,
    `Tanggal SJ : ${record.tanggal_sj || '-'}`,
    `Rute : ${record.source_name || '-'} → ${record.destination_name || record.store_name}`,
    `Ringkasan : SJ *${totals.total_qty_sj} pcs* · Fisik *${totals.total_qty_fisik} pcs* · Kurang *${totals.total_kurang}* · Lebih *${totals.total_lebih}*`,
  ];

  if (kurangItems.length === 0 && lebihItems.length === 0) {
    lines.push('', 'Status : *Lengkap & Sesuai (0 selisih)*');
  } else {
    if (kurangItems.length > 0) {
      lines.push('', `*Selisih Kurang (${kurangItems.length} SKU · -${totals.total_kurang} pcs):*`);
      kurangItems.forEach((it, idx) => {
        const diff = (Number(it.qty_sj) || 0) - (Number(it.qty_fisik) || 0);
        const sz = it.size && it.size !== '-' ? ` — Size ${it.size}` : '';
        lines.push(
          `${idx + 1}. ${it.nama_produk}${sz}\n   SKU: ${it.sku} · SJ ${it.qty_sj} / Fisik ${it.qty_fisik} (*-${diff} pcs*)`
        );
      });
    }
    if (lebihItems.length > 0) {
      lines.push('', `*Selisih Lebih / Ekstra (${lebihItems.length} SKU · +${totals.total_lebih} pcs):*`);
      lebihItems.forEach((it, idx) => {
        const diff = (Number(it.qty_fisik) || 0) - (Number(it.qty_sj) || 0);
        const sz = it.size && it.size !== '-' ? ` — Size ${it.size}` : '';
        const extraTag = it.is_extra ? ' · Ekstra' : '';
        lines.push(
          `${idx + 1}. ${it.nama_produk}${sz}\n   SKU: ${it.sku}${extraTag} · SJ ${it.qty_sj} / Fisik ${it.qty_fisik} (*+${diff} pcs*)`
        );
      });
    }
  }

  if (record.notes?.trim()) {
    lines.push('', `*Catatan:* ${record.notes.trim()}`);
  }

  const photos = (record.photo_urls || []).filter((u) => u && !u.startsWith('data:'));
  if (photos.length > 0) {
    lines.push('', `*Foto Dokumentasi (${photos.length}):*`);
    photos.forEach((u, i) => lines.push(`${i + 1}. ${u}`));
  }

  return lines.join('\n');
}

// =============================================================================
// 3. BUYING STAFF API + EMAIL SETUP (HRD, FINANCE, MD)
// =============================================================================

export async function fetchBuyingStaffRequests(forceRefresh = false) {
  return fetchCollectionRecords<BuyingStaffRecord>('buying_staff', forceRefresh);
}

export async function saveBuyingStaffRequest(record: BuyingStaffRecord) {
  return upsertCollectionRecord<BuyingStaffRecord>('buying_staff', record);
}

export async function deleteBuyingStaffRequest(id: string) {
  return deleteCollectionRecord<BuyingStaffRecord>('buying_staff', id);
}

let emailConfigMemCache: { value: BuyingStaffEmailConfig; fetchedAt: number; watermark: string } | null = null;

export function parseEmailListInput(raw: string): string[] {
  return Array.from(
    new Set(
      String(raw || '')
        .split(/[\n,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@') && e.includes('.'))
    )
  );
}

export async function fetchBuyingStaffEmailConfig(forceRefresh = false): Promise<BuyingStaffEmailConfig> {
  const now = Date.now();
  if (!forceRefresh && emailConfigMemCache && now - emailConfigMemCache.fetchedAt < SWR_TTL_MS) {
    return emailConfigMemCache.value;
  }

  let localSnap: { value: BuyingStaffEmailConfig; watermark: string } | null = null;
  try {
    const raw = await getLocalDbMeta<any>(SETTINGS_SPEC.idbKey);
    if (raw && raw.value) {
      localSnap = { value: { ...DEFAULT_BUYING_STAFF_EMAIL_CONFIG, ...raw.value }, watermark: String(raw.watermark || '') };
    }
  } catch {}

  if (!missingTableSet.has(SETTINGS_SPEC.table)) {
    try {
      const rows = await fulfilmentSupabaseFetch<any[]>(
        SETTINGS_SPEC.table,
        'GET',
        null,
        'select=setting_key,setting_value,updated_by,updated_at&setting_key=eq.buying_staff_email_config&limit=1'
      );
      if (Array.isArray(rows) && rows[0]?.setting_value) {
        const cfg: BuyingStaffEmailConfig = {
          ...DEFAULT_BUYING_STAFF_EMAIL_CONFIG,
          ...rows[0].setting_value,
          updated_by: rows[0].updated_by,
          updated_at: rows[0].updated_at,
        };
        emailConfigMemCache = { value: cfg, fetchedAt: now, watermark: String(rows[0].updated_at || '') };
        await setLocalDbMeta(SETTINGS_SPEC.idbKey, { value: cfg, watermark: emailConfigMemCache.watermark }).catch(() => {});
        return cfg;
      }
    } catch (err) {
      if (isFulfilmentMissingTableError(err)) {
        markMissingSupabaseBTable(SETTINGS_SPEC.table);
      }
    }
  }

  try {
    const wm = await fetchSupabaseWatermark(
      'wms_system_docs',
      'updated_at',
      `section_id=eq.${encodeURIComponent(SETTINGS_SPEC.docKey)}`
    );
    if (wm && wm.totalCount === 0) {
      emailConfigMemCache = { value: DEFAULT_BUYING_STAFF_EMAIL_CONFIG, fetchedAt: now, watermark: '' };
      return DEFAULT_BUYING_STAFF_EMAIL_CONFIG;
    }
    if (!forceRefresh && wm && localSnap && wm.latestMarker && wm.latestMarker === localSnap.watermark) {
      emailConfigMemCache = { value: localSnap.value, fetchedAt: now, watermark: wm.latestMarker };
      return localSnap.value;
    }

    const docs = await getSystemDocs(SETTINGS_SPEC.docKey, true);
    const rawContent = docs?.[0]?.content;
    let parsed: Partial<BuyingStaffEmailConfig> = {};
    if (typeof rawContent === 'string' && rawContent.trim()) {
      try {
        parsed = JSON.parse(rawContent);
      } catch {}
    } else if (rawContent && typeof rawContent === 'object') {
      parsed = rawContent as Partial<BuyingStaffEmailConfig>;
    }
    const cfg: BuyingStaffEmailConfig = {
      ...DEFAULT_BUYING_STAFF_EMAIL_CONFIG,
      ...parsed,
    };
    const latestWm = wm?.latestMarker || docs?.[0]?.updated_at || new Date().toISOString();
    emailConfigMemCache = { value: cfg, fetchedAt: now, watermark: latestWm };
    await setLocalDbMeta(SETTINGS_SPEC.idbKey, { value: cfg, watermark: latestWm }).catch(() => {});
    return cfg;
  } catch {
    return localSnap?.value || DEFAULT_BUYING_STAFF_EMAIL_CONFIG;
  }
}

export async function saveBuyingStaffEmailConfig(
  config: BuyingStaffEmailConfig,
  updatedBy?: string
): Promise<BuyingStaffEmailConfig> {
  const nowIso = new Date().toISOString();
  const clean: BuyingStaffEmailConfig = {
    hrd_emails: Array.from(new Set(config.hrd_emails.map((e) => e.trim().toLowerCase()).filter(Boolean))),
    finance_emails: Array.from(new Set(config.finance_emails.map((e) => e.trim().toLowerCase()).filter(Boolean))),
    md_emails: Array.from(new Set(config.md_emails.map((e) => e.trim().toLowerCase()).filter(Boolean))),
    warehouse_cc_emails: Array.from(new Set(config.warehouse_cc_emails.map((e) => e.trim().toLowerCase()).filter(Boolean))),
    auto_send_on_submit: Boolean(config.auto_send_on_submit),
    subject_prefix: (config.subject_prefix || '[Buying Staff]').trim(),
    updated_by: updatedBy || config.updated_by || 'warehouse',
    updated_at: nowIso,
  };

  let savedToB = false;
  if (!missingTableSet.has(SETTINGS_SPEC.table)) {
    try {
      await fulfilmentSupabaseFetch(
        SETTINGS_SPEC.table,
        'POST',
        [
          {
            setting_key: 'buying_staff_email_config',
            setting_value: clean,
            updated_by: clean.updated_by,
            updated_at: nowIso,
          },
        ],
        'on_conflict=setting_key',
        false
      );
      savedToB = true;
    } catch (err) {
      if (isFulfilmentMissingTableError(err)) {
        markMissingSupabaseBTable(SETTINGS_SPEC.table);
      }
    }
  }

  if (!savedToB) {
    await saveSystemDoc({
      section_id: SETTINGS_SPEC.docKey,
      content: JSON.stringify(clean),
      updated_by: clean.updated_by || 'warehouse',
      updated_at: nowIso,
    });
  }

  emailConfigMemCache = { value: clean, fetchedAt: Date.now(), watermark: nowIso };
  await setLocalDbMeta(SETTINGS_SPEC.idbKey, { value: clean, watermark: nowIso }).catch(() => {});
  return clean;
}

export function isStoreFulfillmentSource(fulfillment?: string): boolean {
  const f = String(fulfillment || '').trim().toLowerCase();
  if (!f) return false;
  if (f.includes('gudang') || f.includes('warehouse') || f.includes('marketplace') || f === 'wh') {
    return false;
  }
  return true;
}

export function buyingStaffRequiresSjToWh(items: BuyingStaffItem[]): boolean {
  return (items || []).some((it) => isStoreFulfillmentSource(it.fulfillment));
}

export function buildBuyingStaffEmailHtml(
  record: BuyingStaffRecord,
  config: BuyingStaffEmailConfig
): { subject: string; html: string; fromName: string } {
  const brandName = getFormalStoreBrandName(record.store_name);
  const prefix = config.subject_prefix || '[Buying Staff]';
  const subject = `${prefix} Pengajuan Pembelian Karyawan ${record.nama_karyawan} — ${record.request_no}`;

  const fmtRp = (n: number) =>
    n > 0 ? `Rp ${Math.round(n).toLocaleString('id-ID')}` : '-';

  const rowsHtml = (record.items || [])
    .map(
      (it, idx) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 9px 8px; text-align: center; font-size: 12px; color: #64748b;">${idx + 1}</td>
        <td style="padding: 9px 8px; font-size: 12px; color: #0f172a; font-weight: 600;">${it.nama_produk || '-'}</td>
        <td style="padding: 9px 8px; text-align: center; font-size: 12px; color: #334155;">${it.size || '-'}</td>
        <td style="padding: 9px 8px; font-size: 11px; font-family: monospace; color: #475569;">${it.sku || '-'}</td>
        <td style="padding: 9px 8px; text-align: center; font-size: 12px; font-weight: 700; color: #0f172a;">${it.qty || 1}</td>
        <td style="padding: 9px 8px; font-size: 12px; color: #1e293b;">${it.fulfillment || 'Gudang Pusat'}</td>
        <td style="padding: 9px 8px; text-align: right; font-size: 12px; font-family: monospace; color: #0f172a;">${fmtRp((Number(it.price) || 0) * (Number(it.qty) || 1))}</td>
      </tr>
    `
    )
    .join('');

  const html = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><title>${subject}</title></head>
    <body style="margin:0;padding:20px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
      <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
        <div style="background:#0f172a;color:#ffffff;padding:24px;">
          <div style="font-size:12px;letter-spacing:1.4px;text-transform:uppercase;color:#94a3b8;font-weight:700;">CHOCOCHIPS INTERNAL · BUYING STAFF</div>
          <div style="font-size:18px;font-weight:800;margin-top:6px;">Pengajuan Pembelian Produk Karyawan</div>
          <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">No. Pengajuan: ${record.request_no} · Store: ${brandName}</div>
        </div>
        <div style="padding:22px;">
          <table style="width:100%;border-collapse:collapse;font-size:12.5px;color:#334155;margin-bottom:16px;background:#f8fafc;border:1px solid #e2e8f0;">
            <tr><td style="padding:8px 12px;width:180px;color:#64748b;font-weight:600;">Nama Karyawan</td><td style="padding:8px 12px;font-weight:700;color:#0f172a;">${record.nama_karyawan}${record.nik_karyawan ? ` (NIK: ${record.nik_karyawan})` : ''}</td></tr>
            <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">Divisi / Store</td><td style="padding:8px 12px;">${record.divisi_karyawan || '-'} · ${record.store_name}</td></tr>
            <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">PIC Pengaju</td><td style="padding:8px 12px;">${record.pic_pengaju || '-'}</td></tr>
            <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">Metode Pembayaran</td><td style="padding:8px 12px;font-weight:600;">${record.metode_bayar || 'Potong Gaji'}</td></tr>
            ${record.no_sj_to_wh ? `<tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">No. Surat Jalan to WH</td><td style="padding:8px 12px;font-family:monospace;font-weight:700;color:#0f172a;">${record.no_sj_to_wh}</td></tr>` : ''}
            ${record.notes ? `<tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">Catatan</td><td style="padding:8px 12px;">${record.notes}</td></tr>` : ''}
          </table>

          <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:8px;">Rincian Produk & Sumber Fulfilment (${record.total_qty} pcs)</div>
          <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;">
            <thead>
              <tr style="background:#f1f5f9;text-align:left;font-size:11px;text-transform:uppercase;color:#475569;border-bottom:2px solid #cbd5e1;">
                <th style="padding:8px;text-align:center;width:32px;">No</th>
                <th style="padding:8px;">Nama Produk</th>
                <th style="padding:8px;text-align:center;width:54px;">Size</th>
                <th style="padding:8px;width:110px;">SKU</th>
                <th style="padding:8px;text-align:center;width:44px;">Qty</th>
                <th style="padding:8px;width:140px;">Fulfilment</th>
                <th style="padding:8px;text-align:right;width:100px;">Estimasi</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="text-align:right;margin-top:12px;font-size:13px;font-weight:700;color:#0f172a;">
            Total Qty: ${record.total_qty} pcs · Estimasi Nilai: ${fmtRp(record.total_nominal)}
          </div>
        </div>
        <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 22px;font-size:11px;color:#64748b;text-align:center;">
          Dikirim otomatis oleh sistem layanan Store Chocochips kepada tim HRD, Finance, dan MD.
        </div>
      </div>
    </body>
    </html>
  `;

  return { subject, html, fromName: brandName };
}

export async function dispatchBuyingStaffEmail(
  record: BuyingStaffRecord,
  configOverride?: BuyingStaffEmailConfig
): Promise<{ success: boolean; recipients: string[]; message: string }> {
  const config = configOverride || (await fetchBuyingStaffEmailConfig(false));
  const primaryRecipients = Array.from(
    new Set([
      ...(config.hrd_emails || []),
      ...(config.finance_emails || []),
      ...(config.md_emails || []),
    ].filter(Boolean))
  );
  const ccRecipients = Array.from(
    new Set((config.warehouse_cc_emails || []).filter((e) => e && !primaryRecipients.includes(e)))
  );

  if (primaryRecipients.length === 0) {
    return {
      success: false,
      recipients: [],
      message: 'Alamat email HRD / Finance / MD belum diatur oleh Warehouse.',
    };
  }

  const { subject, html, fromName } = buildBuyingStaffEmailHtml(record, config);
  const res = await sendEmailViaGas({
    to: primaryRecipients.join(','),
    cc: ccRecipients.length > 0 ? ccRecipients.join(',') : undefined,
    subject,
    htmlBody: html,
    fromName,
  });

  return {
    success: res.success,
    recipients: [...primaryRecipients, ...ccRecipients],
    message: res.message,
  };
}

// =============================================================================
// 4. STORE PRODUCT REQUEST API
// =============================================================================

export async function fetchStoreProductRequests(forceRefresh = false) {
  return fetchCollectionRecords<StoreProductRequestRecord>('request_produk', forceRefresh);
}

export async function saveStoreProductRequest(record: StoreProductRequestRecord) {
  return upsertCollectionRecord<StoreProductRequestRecord>('request_produk', record);
}

export async function deleteStoreProductRequest(id: string) {
  return deleteCollectionRecord<StoreProductRequestRecord>('request_produk', id);
}

// =============================================================================
// 5. HISTORI LABEL PAKET STORE & AUTO-FILL TERISOLASI PER USER LOGIN
// =============================================================================

export interface StoreLabelPaketRecord {
  id: string;
  id_paket: string;
  store_name: string;
  store_code: string;
  created_by_username: string;
  pic_store: string; // Penanda penginput — TIDAK PERNAH dicetak pada stiker A6
  pengirim_nama: string;
  pengirim_telp: string;
  penerima_nama: string;
  penerima_telp: string;
  penerima_alamat: string;
  deskripsi: string;
  ekspedisi: string;
  qr_content: string;
  print_count: number;
  last_printed_at?: string | null;
  source_mode: 'manual' | 'csv_import';
  created_at: string;
  updated_at: string;
}

export interface StoreLabelAddressRecord {
  id: string;
  owner_username: string;
  store_name: string;
  store_code: string;
  nama_penerima: string;
  no_telp: string;
  alamat: string;
  keterangan?: string;
  jasa_kirim?: string;
  created_at: string;
  updated_at: string;
}

const LABEL_HISTORY_SPEC = {
  table: 'store_label_paket_history',
  docKey: 'wms_store_label_paket_history_v1',
  idbPrefix: 'wms_idb_store_label_paket_history_v1_',
  maxDocRecords: 600,
};

const LABEL_ADDR_SPEC = {
  table: 'store_label_address_book',
  docKey: 'wms_store_label_addresses_v1',
  idbPrefix: 'wms_idb_store_label_addresses_v1_',
  maxDocRecords: 500,
};

const labelHistoryCacheMap = new Map<string, CachedListEnvelope<StoreLabelPaketRecord>>();
const inflightLabelHistoryMap = new Map<string, Promise<StoreLabelPaketRecord[]>>();

const labelAddressCacheMap = new Map<string, CachedListEnvelope<StoreLabelAddressRecord>>();
const inflightLabelAddressMap = new Map<string, Promise<StoreLabelAddressRecord[]>>();

function normalizeOwnerUsername(username?: string): string {
  return String(username || '').trim().toLowerCase();
}

function getLabelHistoryScopeKey(ownerKey: string, includeAllStores?: boolean): string {
  return includeAllStores ? 'all' : `user:${ownerKey}`;
}

function getLabelHistoryIdbKey(scopeKey: string): string {
  return `${LABEL_HISTORY_SPEC.idbPrefix}${scopeKey}`;
}

function getLabelAddrIdbKey(ownerKey: string): string {
  return `${LABEL_ADDR_SPEC.idbPrefix}addr:${ownerKey}`;
}

function normalizeLabelPaketRecord(raw: any): StoreLabelPaketRecord {
  const nowIso = new Date().toISOString();
  const idPaket = String(raw?.id_paket || '').trim();
  return {
    id: String(raw?.id || `lblrec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
    id_paket: idPaket,
    store_name: String(raw?.store_name || '').trim(),
    store_code: String(raw?.store_code || '').trim().toUpperCase(),
    created_by_username: normalizeOwnerUsername(raw?.created_by_username),
    pic_store: String(raw?.pic_store || '').trim(),
    pengirim_nama: String(raw?.pengirim_nama || '').trim(),
    pengirim_telp: String(raw?.pengirim_telp || '').trim(),
    penerima_nama: String(raw?.penerima_nama || '').trim(),
    penerima_telp: String(raw?.penerima_telp || '').trim(),
    penerima_alamat: String(raw?.penerima_alamat || '').trim(),
    deskripsi: String(raw?.deskripsi || '').trim(),
    ekspedisi: String(raw?.ekspedisi || '').trim(),
    qr_content: String(raw?.qr_content || (idPaket ? `Manual paket + ID: ${idPaket}` : '')).trim(),
    print_count: Math.max(0, Number(raw?.print_count) || 0),
    last_printed_at: raw?.last_printed_at ? String(raw.last_printed_at) : null,
    source_mode: raw?.source_mode === 'csv_import' ? 'csv_import' : 'manual',
    created_at: String(raw?.created_at || nowIso),
    updated_at: String(raw?.updated_at || raw?.created_at || nowIso),
  };
}

function normalizeLabelAddressRecord(raw: any): StoreLabelAddressRecord {
  const nowIso = new Date().toISOString();
  return {
    id: String(raw?.id || `saddr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
    owner_username: normalizeOwnerUsername(raw?.owner_username),
    store_name: String(raw?.store_name || '').trim(),
    store_code: String(raw?.store_code || '').trim().toUpperCase(),
    nama_penerima: String(raw?.nama_penerima || '').trim(),
    no_telp: String(raw?.no_telp || '').trim(),
    alamat: String(raw?.alamat || '').trim(),
    keterangan: String(raw?.keterangan || '').trim(),
    jasa_kirim: String(raw?.jasa_kirim || '').trim(),
    created_at: String(raw?.created_at || nowIso),
    updated_at: String(raw?.updated_at || raw?.created_at || nowIso),
  };
}

export function invalidateStoreLabelCaches(ownerUsername?: string): void {
  if (!ownerUsername) {
    labelHistoryCacheMap.clear();
    labelAddressCacheMap.clear();
    return;
  }
  const ownerKey = normalizeOwnerUsername(ownerUsername);
  labelHistoryCacheMap.delete(`user:${ownerKey}`);
  labelHistoryCacheMap.delete('all');
  labelAddressCacheMap.delete(`addr:${ownerKey}`);
}

export async function fetchStoreLabelPaketHistory(params: {
  ownerUsername: string;
  includeAllStores?: boolean;
  forceRefresh?: boolean;
}): Promise<{ items: StoreLabelPaketRecord[]; storageMode: 'supabase_b' | 'system_docs' }> {
  const ownerKey = normalizeOwnerUsername(params.ownerUsername);
  const includeAllStores = Boolean(params.includeAllStores);
  const forceRefresh = Boolean(params.forceRefresh);

  if (!includeAllStores && !ownerKey) {
    return { items: [], storageMode: 'supabase_b' };
  }

  const scopeKey = getLabelHistoryScopeKey(ownerKey, includeAllStores);
  const idbKey = getLabelHistoryIdbKey(scopeKey);
  const now = Date.now();

  if (!forceRefresh) {
    const mem = labelHistoryCacheMap.get(scopeKey);
    if (mem && now - mem.fetchedAt < SWR_TTL_MS) {
      return { items: mem.items, storageMode: mem.storageMode };
    }
  }

  const inflight = inflightLabelHistoryMap.get(scopeKey);
  if (inflight && !forceRefresh) {
    const items = await inflight;
    const mem = labelHistoryCacheMap.get(scopeKey);
    return { items, storageMode: mem?.storageMode || 'supabase_b' };
  }

  const run = (async (): Promise<StoreLabelPaketRecord[]> => {
    let idbEnvelope: {
      items: StoreLabelPaketRecord[];
      watermark: string;
      count: number;
      storageMode: 'supabase_b' | 'system_docs';
    } | null = null;
    try {
      const raw = await getLocalDbMeta<any>(idbKey);
      if (raw && Array.isArray(raw.items)) {
        const filteredIdb = includeAllStores
          ? raw.items.map(normalizeLabelPaketRecord)
          : raw.items
              .map(normalizeLabelPaketRecord)
              .filter((r: StoreLabelPaketRecord) => r.created_by_username === ownerKey);
        idbEnvelope = {
          items: sortByCreatedDesc(filteredIdb),
          watermark: String(raw.watermark || ''),
          count: Number(raw.count) || filteredIdb.length,
          storageMode: raw.storageMode === 'system_docs' ? 'system_docs' : 'supabase_b',
        };
      }
    } catch {}

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineItems = idbEnvelope?.items || [];
      labelHistoryCacheMap.set(scopeKey, {
        items: offlineItems,
        storageMode: idbEnvelope?.storageMode || 'system_docs',
        watermark: idbEnvelope?.watermark || '',
        count: offlineItems.length,
        fetchedAt: Date.now(),
      });
      return offlineItems;
    }

    // 1. Primary: Supabase B (dengan filter owner langsung di query saat ter-scope per user)
    if (!missingTableSet.has(LABEL_HISTORY_SPEC.table)) {
      try {
        const ownerFilter = includeAllStores
          ? ''
          : `created_by_username=eq.${encodeURIComponent(ownerKey)}`;
        const wm = await fetchFulfilmentWatermark(
          LABEL_HISTORY_SPEC.table,
          'updated_at',
          ownerFilter
        );
        if (
          !forceRefresh &&
          wm &&
          idbEnvelope &&
          idbEnvelope.storageMode === 'supabase_b' &&
          wm.totalCount >= 0 &&
          wm.totalCount === idbEnvelope.count &&
          wm.latestMarker === idbEnvelope.watermark
        ) {
          labelHistoryCacheMap.set(scopeKey, {
            items: idbEnvelope.items,
            storageMode: 'supabase_b',
            watermark: wm.latestMarker,
            count: wm.totalCount,
            fetchedAt: Date.now(),
          });
          return idbEnvelope.items;
        }

        const queryParts = [
          'select=id,id_paket,store_name,store_code,created_by_username,pic_store,pengirim_nama,pengirim_telp,penerima_nama,penerima_telp,penerima_alamat,deskripsi,ekspedisi,qr_content,print_count,last_printed_at,source_mode,created_at,updated_at',
          ...(ownerFilter ? [ownerFilter] : []),
          'order=created_at.desc',
          'limit=500',
        ];
        const rows = await fulfilmentSupabaseFetch<any[]>(
          LABEL_HISTORY_SPEC.table,
          'GET',
          null,
          queryParts.join('&')
        );
        const normalized = sortByCreatedDesc(
          (Array.isArray(rows) ? rows : [])
            .map(normalizeLabelPaketRecord)
            .filter((r) => includeAllStores || r.created_by_username === ownerKey)
        );
        const latestWm = wm?.latestMarker || normalized[0]?.updated_at || '';
        const totalCount = wm && wm.totalCount >= 0 ? wm.totalCount : normalized.length;

        labelHistoryCacheMap.set(scopeKey, {
          items: normalized,
          storageMode: 'supabase_b',
          watermark: latestWm,
          count: totalCount,
          fetchedAt: Date.now(),
        });
        await setLocalDbMeta(idbKey, {
          items: normalized,
          watermark: latestWm,
          count: totalCount,
          storageMode: 'supabase_b',
        }).catch(() => {});
        return normalized;
      } catch (err) {
        if (isFulfilmentMissingTableError(err)) {
          markMissingSupabaseBTable(LABEL_HISTORY_SPEC.table);
        } else {
          console.warn('[StoreServices] Supabase B store_label_paket_history fallback ke system_docs:', err);
        }
      }
    }

    // 2. Fallback: wms_system_docs dengan Watermark Gate ~150B & filter owner ketat
    try {
      const wmDoc = await fetchSupabaseWatermark(
        'wms_system_docs',
        'updated_at',
        `section_id=eq.${encodeURIComponent(LABEL_HISTORY_SPEC.docKey)}`
      );
      if (wmDoc && wmDoc.totalCount === 0) {
        labelHistoryCacheMap.set(scopeKey, {
          items: [],
          storageMode: 'system_docs',
          watermark: '',
          count: 0,
          fetchedAt: Date.now(),
        });
        await setLocalDbMeta(idbKey, {
          items: [],
          watermark: '',
          count: 0,
          storageMode: 'system_docs',
        }).catch(() => {});
        return [];
      }

      if (
        !forceRefresh &&
        wmDoc &&
        idbEnvelope &&
        idbEnvelope.storageMode === 'system_docs' &&
        wmDoc.latestMarker &&
        wmDoc.latestMarker === idbEnvelope.watermark
      ) {
        labelHistoryCacheMap.set(scopeKey, {
          items: idbEnvelope.items,
          storageMode: 'system_docs',
          watermark: wmDoc.latestMarker,
          count: idbEnvelope.items.length,
          fetchedAt: Date.now(),
        });
        return idbEnvelope.items;
      }

      const docs = await getSystemDocs(LABEL_HISTORY_SPEC.docKey, true);
      const doc = Array.isArray(docs) ? docs[0] : undefined;
      const allItems = parseJsonArray<any>(doc?.content).map(normalizeLabelPaketRecord);
      const scopedItems = sortByCreatedDesc(
        includeAllStores
          ? allItems
          : allItems.filter((r) => r.created_by_username === ownerKey)
      );
      const latestWm = wmDoc?.latestMarker || doc?.updated_at || '';

      labelHistoryCacheMap.set(scopeKey, {
        items: scopedItems,
        storageMode: 'system_docs',
        watermark: latestWm,
        count: scopedItems.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(idbKey, {
        items: scopedItems,
        watermark: latestWm,
        count: scopedItems.length,
        storageMode: 'system_docs',
      }).catch(() => {});
      return scopedItems;
    } catch (err) {
      console.warn('[StoreServices] Fallback system_docs histori label paket gagal:', err);
      return idbEnvelope?.items || [];
    }
  })();

  inflightLabelHistoryMap.set(scopeKey, run);
  try {
    const items = await run;
    const mem = labelHistoryCacheMap.get(scopeKey);
    return { items, storageMode: mem?.storageMode || 'system_docs' };
  } finally {
    if (inflightLabelHistoryMap.get(scopeKey) === run) {
      inflightLabelHistoryMap.delete(scopeKey);
    }
  }
}

export async function saveStoreLabelPaketBatch(
  records: StoreLabelPaketRecord[],
  scopeKeyHint?: string
): Promise<StoreLabelPaketRecord[]> {
  if (!Array.isArray(records) || records.length === 0) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Koneksi offline. Simpan histori label paket membutuhkan koneksi internet.');
  }

  const nowIso = new Date().toISOString();
  const payloads: StoreLabelPaketRecord[] = records.map((r) =>
    normalizeLabelPaketRecord({
      ...r,
      created_at: r.created_at || nowIso,
      updated_at: nowIso,
    })
  );

  let savedToSupabaseB = false;
  if (!missingTableSet.has(LABEL_HISTORY_SPEC.table)) {
    try {
      await fulfilmentSupabaseFetch(
        LABEL_HISTORY_SPEC.table,
        'POST',
        payloads,
        'on_conflict=id',
        false
      );
      savedToSupabaseB = true;
    } catch (err) {
      if (isFulfilmentMissingTableError(err)) {
        markMissingSupabaseBTable(LABEL_HISTORY_SPEC.table);
      } else {
        console.warn('[StoreServices] Batch upsert Supabase B store_label_paket_history fallback ke system_docs:', err);
      }
    }
  }

  const touchedOwners = new Set(payloads.map((p) => p.created_by_username).filter(Boolean));
  const incomingIds = new Set(payloads.map((p) => p.id));

  if (!savedToSupabaseB) {
    // STRICT READ anti-data-loss sebelum menggabungkan record milik owner lain
    const existingAll = (await readSystemDocListStrict<any>(LABEL_HISTORY_SPEC.docKey)).map(
      normalizeLabelPaketRecord
    );
    const mergedAll = sortByCreatedDesc([
      ...payloads,
      ...existingAll.filter((r) => !incomingIds.has(r.id)),
    ]).slice(0, LABEL_HISTORY_SPEC.maxDocRecords);

    const actor = payloads[0]?.created_by_username || 'store_label_paket';
    await saveSystemDoc({
      section_id: LABEL_HISTORY_SPEC.docKey,
      content: JSON.stringify(mergedAll),
      updated_by: actor,
      updated_at: nowIso,
    });

    // Update cache memori & IDB untuk setiap owner yang tersentuh + 'all' jika sedang aktif
    for (const ownerKey of touchedOwners) {
      const ownerScope = `user:${ownerKey}`;
      const ownerItems = mergedAll.filter((r) => r.created_by_username === ownerKey);
      labelHistoryCacheMap.set(ownerScope, {
        items: ownerItems,
        storageMode: 'system_docs',
        watermark: nowIso,
        count: ownerItems.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(getLabelHistoryIdbKey(ownerScope), {
        items: ownerItems,
        watermark: nowIso,
        count: ownerItems.length,
        storageMode: 'system_docs',
      }).catch(() => {});
    }

    if (labelHistoryCacheMap.has('all') || scopeKeyHint === 'all') {
      labelHistoryCacheMap.set('all', {
        items: mergedAll,
        storageMode: 'system_docs',
        watermark: nowIso,
        count: mergedAll.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(getLabelHistoryIdbKey('all'), {
        items: mergedAll,
        watermark: nowIso,
        count: mergedAll.length,
        storageMode: 'system_docs',
      }).catch(() => {});
    }
    return payloads;
  }

  // Update cache optimis pasca sukses Supabase B
  for (const ownerKey of touchedOwners) {
    const ownerScope = `user:${ownerKey}`;
    const prev = labelHistoryCacheMap.get(ownerScope)?.items || [];
    const ownerIncoming = payloads.filter((p) => p.created_by_username === ownerKey);
    const nextList = sortByCreatedDesc([
      ...ownerIncoming,
      ...prev.filter((r) => !incomingIds.has(r.id)),
    ]);
    labelHistoryCacheMap.set(ownerScope, {
      items: nextList,
      storageMode: 'supabase_b',
      watermark: nowIso,
      count: nextList.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(getLabelHistoryIdbKey(ownerScope), {
      items: nextList,
      watermark: nowIso,
      count: nextList.length,
      storageMode: 'supabase_b',
    }).catch(() => {});
  }

  if (labelHistoryCacheMap.has('all') || scopeKeyHint === 'all') {
    const prevAll = labelHistoryCacheMap.get('all')?.items || [];
    const nextAll = sortByCreatedDesc([
      ...payloads,
      ...prevAll.filter((r) => !incomingIds.has(r.id)),
    ]);
    labelHistoryCacheMap.set('all', {
      items: nextAll,
      storageMode: 'supabase_b',
      watermark: nowIso,
      count: nextAll.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(getLabelHistoryIdbKey('all'), {
      items: nextAll,
      watermark: nowIso,
      count: nextAll.length,
      storageMode: 'supabase_b',
    }).catch(() => {});
  }

  return payloads;
}

export async function deleteStoreLabelPaketRecord(params: {
  id: string;
  ownerUsername: string;
  allowAnyOwner?: boolean;
}): Promise<void> {
  const { id } = params;
  const ownerKey = normalizeOwnerUsername(params.ownerUsername);
  const allowAnyOwner = Boolean(params.allowAnyOwner);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Koneksi offline. Menghapus histori label paket membutuhkan koneksi internet.');
  }

  const nowIso = new Date().toISOString();
  let deletedFromSupabaseB = false;

  if (!missingTableSet.has(LABEL_HISTORY_SPEC.table)) {
    try {
      const filter = allowAnyOwner
        ? `id=eq.${encodeURIComponent(id)}`
        : `id=eq.${encodeURIComponent(id)}&created_by_username=eq.${encodeURIComponent(ownerKey)}`;
      await fulfilmentSupabaseFetch(LABEL_HISTORY_SPEC.table, 'DELETE', null, filter, false);
      deletedFromSupabaseB = true;
    } catch (err) {
      if (isFulfilmentMissingTableError(err)) {
        markMissingSupabaseBTable(LABEL_HISTORY_SPEC.table);
      } else {
        console.warn('[StoreServices] Delete Supabase B store_label_paket_history fallback:', err);
      }
    }
  }

  if (!deletedFromSupabaseB) {
    const existingAll = (await readSystemDocListStrict<any>(LABEL_HISTORY_SPEC.docKey)).map(
      normalizeLabelPaketRecord
    );
    const nextAll = existingAll.filter((r) => {
      if (r.id !== id) return true;
      if (allowAnyOwner) return false;
      return r.created_by_username !== ownerKey;
    });
    await saveSystemDoc({
      section_id: LABEL_HISTORY_SPEC.docKey,
      content: JSON.stringify(nextAll),
      updated_by: ownerKey || 'store_label_paket',
      updated_at: nowIso,
    });
    invalidateStoreLabelCaches(allowAnyOwner ? undefined : ownerKey);
    const nextOwner = nextAll.filter((r) => r.created_by_username === ownerKey);
    labelHistoryCacheMap.set(`user:${ownerKey}`, {
      items: nextOwner,
      storageMode: 'system_docs',
      watermark: nowIso,
      count: nextOwner.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(getLabelHistoryIdbKey(`user:${ownerKey}`), {
      items: nextOwner,
      watermark: nowIso,
      count: nextOwner.length,
      storageMode: 'system_docs',
    }).catch(() => {});
    if (allowAnyOwner) {
      labelHistoryCacheMap.set('all', {
        items: nextAll,
        storageMode: 'system_docs',
        watermark: nowIso,
        count: nextAll.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(getLabelHistoryIdbKey('all'), {
        items: nextAll,
        watermark: nowIso,
        count: nextAll.length,
        storageMode: 'system_docs',
      }).catch(() => {});
    }
    return;
  }

  // Update cache optimis pasca delete Supabase B
  const ownerScope = `user:${ownerKey}`;
  if (labelHistoryCacheMap.has(ownerScope)) {
    const prev = labelHistoryCacheMap.get(ownerScope)!.items;
    const next = prev.filter((r) => r.id !== id);
    labelHistoryCacheMap.set(ownerScope, {
      items: next,
      storageMode: 'supabase_b',
      watermark: nowIso,
      count: next.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(getLabelHistoryIdbKey(ownerScope), {
      items: next,
      watermark: nowIso,
      count: next.length,
      storageMode: 'supabase_b',
    }).catch(() => {});
  }
  if (labelHistoryCacheMap.has('all')) {
    const prevAll = labelHistoryCacheMap.get('all')!.items;
    const nextAll = prevAll.filter((r) => r.id !== id);
    labelHistoryCacheMap.set('all', {
      items: nextAll,
      storageMode: 'supabase_b',
      watermark: nowIso,
      count: nextAll.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(getLabelHistoryIdbKey('all'), {
      items: nextAll,
      watermark: nowIso,
      count: nextAll.length,
      storageMode: 'supabase_b',
    }).catch(() => {});
  }
}

export async function fetchStoreLabelAddresses(
  ownerUsername: string,
  forceRefresh = false
): Promise<StoreLabelAddressRecord[]> {
  const ownerKey = normalizeOwnerUsername(ownerUsername);
  if (!ownerKey) return [];

  const scopeKey = `addr:${ownerKey}`;
  const idbKey = getLabelAddrIdbKey(ownerKey);
  const now = Date.now();

  if (!forceRefresh) {
    const mem = labelAddressCacheMap.get(scopeKey);
    if (mem && now - mem.fetchedAt < SWR_TTL_MS) {
      return mem.items;
    }
  }

  const inflight = inflightLabelAddressMap.get(scopeKey);
  if (inflight && !forceRefresh) {
    return inflight;
  }

  const run = (async (): Promise<StoreLabelAddressRecord[]> => {
    let idbEnvelope: {
      items: StoreLabelAddressRecord[];
      watermark: string;
      count: number;
      storageMode: 'supabase_b' | 'system_docs';
    } | null = null;
    try {
      const raw = await getLocalDbMeta<any>(idbKey);
      if (raw && Array.isArray(raw.items)) {
        const filtered = raw.items
          .map(normalizeLabelAddressRecord)
          .filter((a: StoreLabelAddressRecord) => a.owner_username === ownerKey);
        idbEnvelope = {
          items: sortByCreatedDesc(filtered),
          watermark: String(raw.watermark || ''),
          count: Number(raw.count) || filtered.length,
          storageMode: raw.storageMode === 'system_docs' ? 'system_docs' : 'supabase_b',
        };
      }
    } catch {}

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineItems = idbEnvelope?.items || [];
      labelAddressCacheMap.set(scopeKey, {
        items: offlineItems,
        storageMode: idbEnvelope?.storageMode || 'system_docs',
        watermark: idbEnvelope?.watermark || '',
        count: offlineItems.length,
        fetchedAt: Date.now(),
      });
      return offlineItems;
    }

    // 1. Primary: Supabase B (selalu ter-scope owner_username)
    if (!missingTableSet.has(LABEL_ADDR_SPEC.table)) {
      try {
        const ownerFilter = `owner_username=eq.${encodeURIComponent(ownerKey)}`;
        const wm = await fetchFulfilmentWatermark(
          LABEL_ADDR_SPEC.table,
          'updated_at',
          ownerFilter
        );
        if (
          !forceRefresh &&
          wm &&
          idbEnvelope &&
          idbEnvelope.storageMode === 'supabase_b' &&
          wm.totalCount >= 0 &&
          wm.totalCount === idbEnvelope.count &&
          wm.latestMarker === idbEnvelope.watermark
        ) {
          labelAddressCacheMap.set(scopeKey, {
            items: idbEnvelope.items,
            storageMode: 'supabase_b',
            watermark: wm.latestMarker,
            count: wm.totalCount,
            fetchedAt: Date.now(),
          });
          return idbEnvelope.items;
        }

        const rows = await fulfilmentSupabaseFetch<any[]>(
          LABEL_ADDR_SPEC.table,
          'GET',
          null,
          `select=id,owner_username,store_name,store_code,nama_penerima,no_telp,alamat,keterangan,jasa_kirim,created_at,updated_at&${ownerFilter}&order=updated_at.desc&limit=500`
        );
        const normalized = sortByCreatedDesc(
          (Array.isArray(rows) ? rows : [])
            .map(normalizeLabelAddressRecord)
            .filter((a) => a.owner_username === ownerKey)
        );
        const latestWm = wm?.latestMarker || normalized[0]?.updated_at || '';
        const totalCount = wm && wm.totalCount >= 0 ? wm.totalCount : normalized.length;

        labelAddressCacheMap.set(scopeKey, {
          items: normalized,
          storageMode: 'supabase_b',
          watermark: latestWm,
          count: totalCount,
          fetchedAt: Date.now(),
        });
        await setLocalDbMeta(idbKey, {
          items: normalized,
          watermark: latestWm,
          count: totalCount,
          storageMode: 'supabase_b',
        }).catch(() => {});
        return normalized;
      } catch (err) {
        if (isFulfilmentMissingTableError(err)) {
          markMissingSupabaseBTable(LABEL_ADDR_SPEC.table);
        } else {
          console.warn('[StoreServices] Supabase B store_label_address_book fallback ke system_docs:', err);
        }
      }
    }

    // 2. Fallback: wms_system_docs dengan filter ketat owner_username
    try {
      const wmDoc = await fetchSupabaseWatermark(
        'wms_system_docs',
        'updated_at',
        `section_id=eq.${encodeURIComponent(LABEL_ADDR_SPEC.docKey)}`
      );
      if (wmDoc && wmDoc.totalCount === 0) {
        labelAddressCacheMap.set(scopeKey, {
          items: [],
          storageMode: 'system_docs',
          watermark: '',
          count: 0,
          fetchedAt: Date.now(),
        });
        await setLocalDbMeta(idbKey, {
          items: [],
          watermark: '',
          count: 0,
          storageMode: 'system_docs',
        }).catch(() => {});
        return [];
      }

      if (
        !forceRefresh &&
        wmDoc &&
        idbEnvelope &&
        idbEnvelope.storageMode === 'system_docs' &&
        wmDoc.latestMarker &&
        wmDoc.latestMarker === idbEnvelope.watermark
      ) {
        labelAddressCacheMap.set(scopeKey, {
          items: idbEnvelope.items,
          storageMode: 'system_docs',
          watermark: wmDoc.latestMarker,
          count: idbEnvelope.items.length,
          fetchedAt: Date.now(),
        });
        return idbEnvelope.items;
      }

      const docs = await getSystemDocs(LABEL_ADDR_SPEC.docKey, true);
      const doc = Array.isArray(docs) ? docs[0] : undefined;
      const allItems = parseJsonArray<any>(doc?.content).map(normalizeLabelAddressRecord);
      const scopedItems = sortByCreatedDesc(
        allItems.filter((a) => a.owner_username === ownerKey)
      );
      const latestWm = wmDoc?.latestMarker || doc?.updated_at || '';

      labelAddressCacheMap.set(scopeKey, {
        items: scopedItems,
        storageMode: 'system_docs',
        watermark: latestWm,
        count: scopedItems.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(idbKey, {
        items: scopedItems,
        watermark: latestWm,
        count: scopedItems.length,
        storageMode: 'system_docs',
      }).catch(() => {});
      return scopedItems;
    } catch (err) {
      console.warn('[StoreServices] Fallback system_docs alamat auto-fill gagal:', err);
      return idbEnvelope?.items || [];
    }
  })();

  inflightLabelAddressMap.set(scopeKey, run);
  try {
    return await run;
  } finally {
    if (inflightLabelAddressMap.get(scopeKey) === run) {
      inflightLabelAddressMap.delete(scopeKey);
    }
  }
}

export async function saveStoreLabelAddressesBatch(params: {
  ownerUsername: string;
  storeName: string;
  storeCode: string;
  items: Array<{
    nama_penerima: string;
    no_telp: string;
    alamat: string;
    keterangan?: string;
    jasa_kirim?: string;
  }>;
}): Promise<{ success: boolean; savedCount: number; message: string }> {
  const ownerKey = normalizeOwnerUsername(params.ownerUsername);
  if (!ownerKey) {
    return { success: false, savedCount: 0, message: 'Sesi login tidak ditemukan.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { success: false, savedCount: 0, message: 'Koneksi offline. Tidak dapat menyimpan alamat Auto-Fill.' };
  }

  const nowIso = new Date().toISOString();
  const scopeKey = `addr:${ownerKey}`;

  // Ambil daftar existing milik user ini untuk deduplikasi berbasis (owner, nama, alamat)
  const existingForOwner = await fetchStoreLabelAddresses(ownerKey, false);
  const existingByKey = new Map<string, StoreLabelAddressRecord>();
  for (const row of existingForOwner) {
    const dedupKey = `${row.nama_penerima.toLowerCase()}||${row.alamat.toLowerCase()}`;
    existingByKey.set(dedupKey, row);
  }

  const uniqueMap = new Map<string, StoreLabelAddressRecord>();
  for (const item of params.items || []) {
    const nama = String(item.nama_penerima || '').trim();
    const alamat = String(item.alamat || '').trim();
    if (!nama || !alamat) continue;
    const dedupKey = `${nama.toLowerCase()}||${alamat.toLowerCase()}`;
    const prev = existingByKey.get(dedupKey);
    uniqueMap.set(dedupKey, {
      id: prev?.id || `saddr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      owner_username: ownerKey,
      store_name: params.storeName || prev?.store_name || '',
      store_code: (params.storeCode || prev?.store_code || '').toUpperCase(),
      nama_penerima: nama,
      no_telp: String(item.no_telp || '').trim(),
      alamat,
      keterangan: String(item.keterangan || '').trim(),
      jasa_kirim: String(item.jasa_kirim || '').trim(),
      created_at: prev?.created_at || nowIso,
      updated_at: nowIso,
    });
  }

  const payloads = Array.from(uniqueMap.values());
  if (payloads.length === 0) {
    return { success: false, savedCount: 0, message: 'Nama dan alamat penerima wajib diisi.' };
  }

  try {
    let savedToSupabaseB = false;
    if (!missingTableSet.has(LABEL_ADDR_SPEC.table)) {
      try {
        await fulfilmentSupabaseFetch(
          LABEL_ADDR_SPEC.table,
          'POST',
          payloads,
          'on_conflict=id',
          false
        );
        savedToSupabaseB = true;
      } catch (err) {
        if (isFulfilmentMissingTableError(err)) {
          markMissingSupabaseBTable(LABEL_ADDR_SPEC.table);
        } else {
          console.warn('[StoreServices] Save Supabase B store_label_address_book fallback:', err);
        }
      }
    }

    const incomingIds = new Set(payloads.map((p) => p.id));
    if (!savedToSupabaseB) {
      const existingAll = (await readSystemDocListStrict<any>(LABEL_ADDR_SPEC.docKey)).map(
        normalizeLabelAddressRecord
      );
      const nextAll = sortByCreatedDesc([
        ...payloads,
        ...existingAll.filter((a) => !incomingIds.has(a.id)),
      ]).slice(0, LABEL_ADDR_SPEC.maxDocRecords);
      await saveSystemDoc({
        section_id: LABEL_ADDR_SPEC.docKey,
        content: JSON.stringify(nextAll),
        updated_by: ownerKey,
        updated_at: nowIso,
      });
      const nextOwner = nextAll.filter((a) => a.owner_username === ownerKey);
      labelAddressCacheMap.set(scopeKey, {
        items: nextOwner,
        storageMode: 'system_docs',
        watermark: nowIso,
        count: nextOwner.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(getLabelAddrIdbKey(ownerKey), {
        items: nextOwner,
        watermark: nowIso,
        count: nextOwner.length,
        storageMode: 'system_docs',
      }).catch(() => {});
    } else {
      const nextOwner = sortByCreatedDesc([
        ...payloads,
        ...existingForOwner.filter((a) => !incomingIds.has(a.id)),
      ]);
      labelAddressCacheMap.set(scopeKey, {
        items: nextOwner,
        storageMode: 'supabase_b',
        watermark: nowIso,
        count: nextOwner.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(getLabelAddrIdbKey(ownerKey), {
        items: nextOwner,
        watermark: nowIso,
        count: nextOwner.length,
        storageMode: 'supabase_b',
      }).catch(() => {});
    }

    return {
      success: true,
      savedCount: payloads.length,
      message: `${payloads.length} alamat tersimpan ke Auto-Fill akun @${ownerKey}.`,
    };
  } catch (err: any) {
    return {
      success: false,
      savedCount: 0,
      message: err?.message || 'Gagal menyimpan alamat Auto-Fill.',
    };
  }
}

export async function deleteStoreLabelAddress(
  ownerUsername: string,
  id: string
): Promise<{ success: boolean; message: string }> {
  const ownerKey = normalizeOwnerUsername(ownerUsername);
  if (!ownerKey) {
    return { success: false, message: 'Sesi login tidak ditemukan.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { success: false, message: 'Koneksi offline. Tidak dapat menghapus alamat Auto-Fill.' };
  }

  const nowIso = new Date().toISOString();
  const scopeKey = `addr:${ownerKey}`;

  try {
    let deletedFromSupabaseB = false;
    if (!missingTableSet.has(LABEL_ADDR_SPEC.table)) {
      try {
        await fulfilmentSupabaseFetch(
          LABEL_ADDR_SPEC.table,
          'DELETE',
          null,
          `id=eq.${encodeURIComponent(id)}&owner_username=eq.${encodeURIComponent(ownerKey)}`,
          false
        );
        deletedFromSupabaseB = true;
      } catch (err) {
        if (isFulfilmentMissingTableError(err)) {
          markMissingSupabaseBTable(LABEL_ADDR_SPEC.table);
        } else {
          console.warn('[StoreServices] Delete Supabase B store_label_address_book fallback:', err);
        }
      }
    }

    if (!deletedFromSupabaseB) {
      const existingAll = (await readSystemDocListStrict<any>(LABEL_ADDR_SPEC.docKey)).map(
        normalizeLabelAddressRecord
      );
      const nextAll = existingAll.filter(
        (a) => !(a.id === id && a.owner_username === ownerKey)
      );
      await saveSystemDoc({
        section_id: LABEL_ADDR_SPEC.docKey,
        content: JSON.stringify(nextAll),
        updated_by: ownerKey,
        updated_at: nowIso,
      });
      const nextOwner = nextAll.filter((a) => a.owner_username === ownerKey);
      labelAddressCacheMap.set(scopeKey, {
        items: nextOwner,
        storageMode: 'system_docs',
        watermark: nowIso,
        count: nextOwner.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(getLabelAddrIdbKey(ownerKey), {
        items: nextOwner,
        watermark: nowIso,
        count: nextOwner.length,
        storageMode: 'system_docs',
      }).catch(() => {});
    } else {
      const prev = labelAddressCacheMap.get(scopeKey)?.items || [];
      const nextOwner = prev.filter((a) => a.id !== id);
      labelAddressCacheMap.set(scopeKey, {
        items: nextOwner,
        storageMode: 'supabase_b',
        watermark: nowIso,
        count: nextOwner.length,
        fetchedAt: Date.now(),
      });
      await setLocalDbMeta(getLabelAddrIdbKey(ownerKey), {
        items: nextOwner,
        watermark: nowIso,
        count: nextOwner.length,
        storageMode: 'supabase_b',
      }).catch(() => {});
    }

    return { success: true, message: 'Alamat dihapus dari Auto-Fill Anda.' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal menghapus alamat Auto-Fill.' };
  }
}

// =============================================================================
// 5B. LABEL PAKET STORE — DURABLE DRAFT & OFFLINE SYNC OUTBOX (INDEXEDDB)
// =============================================================================

export const STORE_LABEL_OFFLINE_EVENT = 'wms_store_label_offline_queue_updated';
const STORE_LABEL_DRAFT_LS_PREFIX = 'wms_store_label_draft_v1_';
const STORE_LABEL_DRAFTS_IDB_KEY = 'wms_idb_store_label_drafts_v1';
const STORE_LABEL_HISTORY_OUTBOX_IDB_KEY = 'wms_idb_store_label_history_outbox_v1';
const STORE_LABEL_ADDR_OUTBOX_IDB_KEY = 'wms_idb_store_label_addr_outbox_v1';
const STORE_LABEL_OUTBOX_IDS_LS_KEY = 'wms_store_label_outbox_ids_v1';

export interface StoreLabelDraftItem {
  id: string;
  pengirim_nama: string;
  pengirim_telp: string;
  penerima_nama: string;
  penerima_telp: string;
  penerima_alamat: string;
  deskripsi: string;
  ekspedisi: string;
  resi: string;
  invoice_no: string;
  qr_content: string;
  pic_store?: string;
  source_mode?: 'manual' | 'csv_import';
}

export interface StoreLabelDraftEnvelope {
  ownerUsername: string;
  labels: StoreLabelDraftItem[];
  form: {
    idPaket: string;
    picStore: string;
    penerimaNama: string;
    penerimaTelp: string;
    penerimaAlamat: string;
    deskripsi: string;
    selectedJasaKirim: string;
    isCustomJasaKirim: boolean;
    customJasaKirim: string;
    qty: number | '';
  };
  savedAt: string;
}

let inflightStoreLabelOutboxSync: Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> | null = null;

function dispatchStoreLabelOfflineEvent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(STORE_LABEL_OFFLINE_EVENT));
  } catch {}
}

function writeStoreLabelOutboxIdsMirror(historyIds: string[], addressIds: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const tokens = Array.from(
      new Set([
        ...historyIds.filter(Boolean).map((id) => `h:${id}`),
        ...addressIds.filter(Boolean).map((id) => `a:${id}`),
      ])
    );
    if (tokens.length === 0) {
      window.localStorage.removeItem(STORE_LABEL_OUTBOX_IDS_LS_KEY);
    } else {
      window.localStorage.setItem(STORE_LABEL_OUTBOX_IDS_LS_KEY, JSON.stringify(tokens));
    }
  } catch {}
}

export function getPendingStoreLabelOfflineCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(STORE_LABEL_OUTBOX_IDS_LS_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === 'string' && t.length > 0).length
      : 0;
  } catch {
    return 0;
  }
}

export function getStoreLabelDraftSync(ownerUsername: string): StoreLabelDraftEnvelope | null {
  const ownerKey = normalizeOwnerUsername(ownerUsername);
  if (typeof window === 'undefined' || !ownerKey) return null;
  try {
    const raw = window.localStorage.getItem(`${STORE_LABEL_DRAFT_LS_PREFIX}${ownerKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoreLabelDraftEnvelope;
    if (
      parsed &&
      normalizeOwnerUsername(parsed.ownerUsername) === ownerKey &&
      Array.isArray(parsed.labels) &&
      parsed.form &&
      parsed.savedAt
    ) {
      return parsed;
    }
  } catch {}
  return null;
}

export async function loadStoreLabelDraftAsync(
  ownerUsername: string
): Promise<StoreLabelDraftEnvelope | null> {
  const ownerKey = normalizeOwnerUsername(ownerUsername);
  if (!ownerKey) return null;

  const lsDraft = getStoreLabelDraftSync(ownerKey);
  let idbDraft: StoreLabelDraftEnvelope | null = null;
  try {
    const allDrafts = await getLocalDbMeta<Record<string, StoreLabelDraftEnvelope>>(
      STORE_LABEL_DRAFTS_IDB_KEY
    );
    const candidate = allDrafts?.[ownerKey];
    if (
      candidate &&
      normalizeOwnerUsername(candidate.ownerUsername) === ownerKey &&
      Array.isArray(candidate.labels) &&
      candidate.form &&
      candidate.savedAt
    ) {
      idbDraft = candidate;
    }
  } catch {}

  if (!lsDraft && !idbDraft) return null;
  if (lsDraft && !idbDraft) return lsDraft;
  if (!lsDraft && idbDraft) return idbDraft;
  const lsTs = new Date(lsDraft!.savedAt).getTime() || 0;
  const idbTs = new Date(idbDraft!.savedAt).getTime() || 0;
  return idbTs > lsTs ? idbDraft : lsDraft;
}

export async function saveStoreLabelDraft(draft: StoreLabelDraftEnvelope): Promise<void> {
  const ownerKey = normalizeOwnerUsername(draft.ownerUsername);
  if (!ownerKey) return;

  const normalized: StoreLabelDraftEnvelope = {
    ...draft,
    ownerUsername: ownerKey,
    savedAt: draft.savedAt || new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        `${STORE_LABEL_DRAFT_LS_PREFIX}${ownerKey}`,
        JSON.stringify(normalized)
      );
    } catch {
      // Fallback ke IndexedDB bila localStorage penuh
    }
  }

  try {
    const existing =
      (await getLocalDbMeta<Record<string, StoreLabelDraftEnvelope>>(STORE_LABEL_DRAFTS_IDB_KEY)) ||
      {};
    await setLocalDbMeta(STORE_LABEL_DRAFTS_IDB_KEY, {
      ...existing,
      [ownerKey]: normalized,
    });
  } catch {}
}

export async function clearStoreLabelDraft(ownerUsername: string): Promise<void> {
  const ownerKey = normalizeOwnerUsername(ownerUsername);
  if (!ownerKey) return;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(`${STORE_LABEL_DRAFT_LS_PREFIX}${ownerKey}`);
    } catch {}
  }

  try {
    const existing =
      (await getLocalDbMeta<Record<string, StoreLabelDraftEnvelope>>(STORE_LABEL_DRAFTS_IDB_KEY)) ||
      {};
    if (existing && ownerKey in existing) {
      const nextMap = { ...existing };
      delete nextMap[ownerKey];
      await setLocalDbMeta(STORE_LABEL_DRAFTS_IDB_KEY, nextMap);
    }
  } catch {}
}

export async function getPendingStoreLabelHistoryOutboxMapAsync(): Promise<
  Map<string, StoreLabelPaketRecord>
> {
  const map = new Map<string, StoreLabelPaketRecord>();
  try {
    const rows = await getLocalDbMeta<StoreLabelPaketRecord[]>(STORE_LABEL_HISTORY_OUTBOX_IDB_KEY);
    if (Array.isArray(rows)) {
      for (const r of rows) {
        if (r && r.id) map.set(r.id, normalizeLabelPaketRecord(r));
      }
    }
  } catch {}
  return map;
}

export async function getPendingStoreLabelAddressOutboxMapAsync(): Promise<
  Map<string, StoreLabelAddressRecord>
> {
  const map = new Map<string, StoreLabelAddressRecord>();
  try {
    const rows = await getLocalDbMeta<StoreLabelAddressRecord[]>(STORE_LABEL_ADDR_OUTBOX_IDB_KEY);
    if (Array.isArray(rows)) {
      for (const r of rows) {
        if (r && r.id) map.set(r.id, normalizeLabelAddressRecord(r));
      }
    }
  } catch {}
  return map;
}

async function refreshStoreLabelOutboxMirrorAsync(): Promise<{
  historyIds: string[];
  addressIds: string[];
}> {
  const [hMap, aMap] = await Promise.all([
    getPendingStoreLabelHistoryOutboxMapAsync(),
    getPendingStoreLabelAddressOutboxMapAsync(),
  ]);
  const historyIds = Array.from(hMap.keys());
  const addressIds = Array.from(aMap.keys());
  writeStoreLabelOutboxIdsMirror(historyIds, addressIds);
  return { historyIds, addressIds };
}

async function enqueueStoreLabelHistoryOutboxAsync(
  records: StoreLabelPaketRecord[],
  scopeKeyHint?: string
): Promise<StoreLabelPaketRecord[]> {
  const nowIso = new Date().toISOString();
  const payloads = records.map((r) =>
    normalizeLabelPaketRecord({
      ...r,
      created_at: r.created_at || nowIso,
      updated_at: nowIso,
    })
  );

  // 1. Tulis ke IndexedDB outbox
  const [hMap, aMap] = await Promise.all([
    getPendingStoreLabelHistoryOutboxMapAsync(),
    getPendingStoreLabelAddressOutboxMapAsync(),
  ]);
  for (const p of payloads) {
    hMap.set(p.id, p);
  }
  const nextOutbox = sortByCreatedDesc(Array.from(hMap.values()));
  await setLocalDbMeta(STORE_LABEL_HISTORY_OUTBOX_IDB_KEY, nextOutbox);
  writeStoreLabelOutboxIdsMirror(
    nextOutbox.map((r) => r.id),
    Array.from(aMap.keys())
  );

  // 2. Optimistically merge ke cache memori & IndexedDB per scope agar aman saat refresh offline
  const incomingIds = new Set(payloads.map((p) => p.id));
  const touchedOwners = new Set(payloads.map((p) => p.created_by_username).filter(Boolean));
  for (const ownerKey of touchedOwners) {
    const scopeKey = `user:${ownerKey}`;
    const idbKey = getLabelHistoryIdbKey(scopeKey);
    const cachedMem = labelHistoryCacheMap.get(scopeKey);
    let baseList = cachedMem?.items || [];
    let storageMode: 'supabase_b' | 'system_docs' = cachedMem?.storageMode || 'system_docs';
    let watermark = cachedMem?.watermark || '';
    if (baseList.length === 0) {
      try {
        const raw = await getLocalDbMeta<any>(idbKey);
        if (raw && Array.isArray(raw.items)) {
          baseList = raw.items.map(normalizeLabelPaketRecord);
          storageMode = raw.storageMode === 'supabase_b' ? 'supabase_b' : 'system_docs';
          watermark = String(raw.watermark || '');
        }
      } catch {}
    }
    const ownerIncoming = payloads.filter((p) => p.created_by_username === ownerKey);
    const nextList = sortByCreatedDesc([
      ...ownerIncoming,
      ...baseList.filter((r) => !incomingIds.has(r.id) && r.created_by_username === ownerKey),
    ]);
    labelHistoryCacheMap.set(scopeKey, {
      items: nextList,
      storageMode,
      watermark,
      count: nextList.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(idbKey, {
      items: nextList,
      watermark,
      count: nextList.length,
      storageMode,
    }).catch(() => {});
  }

  if (labelHistoryCacheMap.has('all') || scopeKeyHint === 'all') {
    const idbKeyAll = getLabelHistoryIdbKey('all');
    const cachedAll = labelHistoryCacheMap.get('all');
    let baseAll = cachedAll?.items || [];
    let storageModeAll: 'supabase_b' | 'system_docs' = cachedAll?.storageMode || 'system_docs';
    let watermarkAll = cachedAll?.watermark || '';
    if (baseAll.length === 0) {
      try {
        const raw = await getLocalDbMeta<any>(idbKeyAll);
        if (raw && Array.isArray(raw.items)) {
          baseAll = raw.items.map(normalizeLabelPaketRecord);
          storageModeAll = raw.storageMode === 'supabase_b' ? 'supabase_b' : 'system_docs';
          watermarkAll = String(raw.watermark || '');
        }
      } catch {}
    }
    const nextAll = sortByCreatedDesc([
      ...payloads,
      ...baseAll.filter((r) => !incomingIds.has(r.id)),
    ]);
    labelHistoryCacheMap.set('all', {
      items: nextAll,
      storageMode: storageModeAll,
      watermark: watermarkAll,
      count: nextAll.length,
      fetchedAt: Date.now(),
    });
    await setLocalDbMeta(idbKeyAll, {
      items: nextAll,
      watermark: watermarkAll,
      count: nextAll.length,
      storageMode: storageModeAll,
    }).catch(() => {});
  }

  dispatchStoreLabelOfflineEvent();
  return payloads;
}

export async function saveStoreLabelPaketBatchOfflineSafe(
  records: StoreLabelPaketRecord[],
  scopeKeyHint?: string
): Promise<{ records: StoreLabelPaketRecord[]; mode: 'cloud' | 'offline_queued' }> {
  if (!Array.isArray(records) || records.length === 0) {
    return { records: [], mode: 'cloud' };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const queued = await enqueueStoreLabelHistoryOutboxAsync(records, scopeKeyHint);
    return { records: queued, mode: 'offline_queued' };
  }

  try {
    const saved = await saveStoreLabelPaketBatch(records, scopeKeyHint);
    // Bersihkan ID yang baru saja sukses disimpan dari outbox bila sebelumnya antre offline
    const hMap = await getPendingStoreLabelHistoryOutboxMapAsync();
    let changed = false;
    for (const r of saved) {
      if (hMap.delete(r.id)) changed = true;
    }
    if (changed) {
      const nextOutbox = sortByCreatedDesc(Array.from(hMap.values()));
      await setLocalDbMeta(STORE_LABEL_HISTORY_OUTBOX_IDB_KEY, nextOutbox);
      const aMap = await getPendingStoreLabelAddressOutboxMapAsync();
      writeStoreLabelOutboxIdsMirror(
        nextOutbox.map((r) => r.id),
        Array.from(aMap.keys())
      );
      dispatchStoreLabelOfflineEvent();
    }
    return { records: saved, mode: 'cloud' };
  } catch (err) {
    if (isLikelyOfflineOrNetworkError(err)) {
      const queued = await enqueueStoreLabelHistoryOutboxAsync(records, scopeKeyHint);
      return { records: queued, mode: 'offline_queued' };
    }
    throw err;
  }
}

export async function fetchStoreLabelPaketHistoryWithOfflineOverlay(params: {
  ownerUsername: string;
  includeAllStores?: boolean;
  forceRefresh?: boolean;
}): Promise<{
  items: StoreLabelPaketRecord[];
  storageMode: 'supabase_b' | 'system_docs';
  pendingOutboxIds: Set<string>;
}> {
  const ownerKey = normalizeOwnerUsername(params.ownerUsername);
  const includeAllStores = Boolean(params.includeAllStores);

  const [{ items: serverItems, storageMode }, hMap] = await Promise.all([
    fetchStoreLabelPaketHistory(params),
    getPendingStoreLabelHistoryOutboxMapAsync(),
  ]);

  const scopedPendingIds = new Set<string>();
  const mergedMap = new Map<string, StoreLabelPaketRecord>();
  for (const r of serverItems) {
    mergedMap.set(r.id, r);
  }
  for (const [id, queued] of hMap.entries()) {
    if (!includeAllStores && queued.created_by_username !== ownerKey) continue;
    scopedPendingIds.add(id);
    const existing = mergedMap.get(id);
    const serverTs = existing?.updated_at ? new Date(existing.updated_at).getTime() : 0;
    const queuedTs = queued?.updated_at ? new Date(queued.updated_at).getTime() : 0;
    if (!existing || queuedTs >= serverTs) {
      mergedMap.set(id, queued);
    }
  }

  return {
    items: sortByCreatedDesc(Array.from(mergedMap.values())),
    storageMode,
    pendingOutboxIds: scopedPendingIds,
  };
}

export async function fetchStoreLabelAddressesWithOfflineOverlay(
  ownerUsername: string,
  forceRefresh = false
): Promise<StoreLabelAddressRecord[]> {
  const ownerKey = normalizeOwnerUsername(ownerUsername);
  if (!ownerKey) return [];

  const [serverItems, aMap] = await Promise.all([
    fetchStoreLabelAddresses(ownerKey, forceRefresh),
    getPendingStoreLabelAddressOutboxMapAsync(),
  ]);

  const mergedByKey = new Map<string, StoreLabelAddressRecord>();
  for (const row of serverItems) {
    const key = `${row.nama_penerima.toLowerCase()}||${row.alamat.toLowerCase()}`;
    mergedByKey.set(key, row);
  }
  for (const queued of aMap.values()) {
    if (queued.owner_username !== ownerKey) continue;
    const key = `${queued.nama_penerima.toLowerCase()}||${queued.alamat.toLowerCase()}`;
    const existing = mergedByKey.get(key);
    const serverTs = existing?.updated_at ? new Date(existing.updated_at).getTime() : 0;
    const queuedTs = queued?.updated_at ? new Date(queued.updated_at).getTime() : 0;
    if (!existing || queuedTs >= serverTs) {
      mergedByKey.set(key, queued);
    }
  }
  return sortByCreatedDesc(Array.from(mergedByKey.values()));
}

async function enqueueStoreLabelAddressesOutboxAsync(params: {
  ownerUsername: string;
  storeName: string;
  storeCode: string;
  items: Array<{
    nama_penerima: string;
    no_telp: string;
    alamat: string;
    keterangan?: string;
    jasa_kirim?: string;
  }>;
}): Promise<{ success: boolean; savedCount: number; offlineQueued: boolean; message: string }> {
  const ownerKey = normalizeOwnerUsername(params.ownerUsername);
  if (!ownerKey) {
    return {
      success: false,
      savedCount: 0,
      offlineQueued: false,
      message: 'Sesi login tidak ditemukan.',
    };
  }

  const nowIso = new Date().toISOString();
  const [hMap, aMap, existingOwner] = await Promise.all([
    getPendingStoreLabelHistoryOutboxMapAsync(),
    getPendingStoreLabelAddressOutboxMapAsync(),
    fetchStoreLabelAddressesWithOfflineOverlay(ownerKey, false),
  ]);

  const existingByKey = new Map<string, StoreLabelAddressRecord>();
  for (const row of existingOwner) {
    existingByKey.set(`${row.nama_penerima.toLowerCase()}||${row.alamat.toLowerCase()}`, row);
  }

  const payloads: StoreLabelAddressRecord[] = [];
  const seen = new Set<string>();
  for (const item of params.items || []) {
    const nama = String(item.nama_penerima || '').trim();
    const alamat = String(item.alamat || '').trim();
    if (!nama || !alamat) continue;
    const dedupKey = `${nama.toLowerCase()}||${alamat.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const prev = existingByKey.get(dedupKey);
    const rec: StoreLabelAddressRecord = {
      id: prev?.id || `saddr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      owner_username: ownerKey,
      store_name: params.storeName || prev?.store_name || '',
      store_code: (params.storeCode || prev?.store_code || '').toUpperCase(),
      nama_penerima: nama,
      no_telp: String(item.no_telp || '').trim(),
      alamat,
      keterangan: String(item.keterangan || '').trim(),
      jasa_kirim: String(item.jasa_kirim || '').trim(),
      created_at: prev?.created_at || nowIso,
      updated_at: nowIso,
    };
    payloads.push(rec);
    aMap.set(rec.id, rec);
  }

  if (payloads.length === 0) {
    return {
      success: false,
      savedCount: 0,
      offlineQueued: false,
      message: 'Nama dan alamat penerima wajib diisi.',
    };
  }

  const nextOutbox = sortByCreatedDesc(Array.from(aMap.values()));
  await setLocalDbMeta(STORE_LABEL_ADDR_OUTBOX_IDB_KEY, nextOutbox);
  writeStoreLabelOutboxIdsMirror(
    Array.from(hMap.keys()),
    nextOutbox.map((a) => a.id)
  );

  // Merge optimis ke cache addr:<owner> agar langsung bisa dipilih offline & pasca refresh
  const scopeKey = `addr:${ownerKey}`;
  const idbKey = getLabelAddrIdbKey(ownerKey);
  const incomingIds = new Set(payloads.map((p) => p.id));
  const cachedAddr = labelAddressCacheMap.get(scopeKey);
  const nextOwner = sortByCreatedDesc([
    ...payloads,
    ...existingOwner.filter((a) => !incomingIds.has(a.id)),
  ]);
  labelAddressCacheMap.set(scopeKey, {
    items: nextOwner,
    storageMode: cachedAddr?.storageMode || 'system_docs',
    watermark: cachedAddr?.watermark || '',
    count: nextOwner.length,
    fetchedAt: Date.now(),
  });
  await setLocalDbMeta(idbKey, {
    items: nextOwner,
    watermark: cachedAddr?.watermark || '',
    count: nextOwner.length,
    storageMode: cachedAddr?.storageMode || 'system_docs',
  }).catch(() => {});

  dispatchStoreLabelOfflineEvent();
  return {
    success: true,
    savedCount: payloads.length,
    offlineQueued: true,
    message: `${payloads.length} alamat tersimpan offline di perangkat & akan sinkron saat online.`,
  };
}

export async function saveStoreLabelAddressesBatchOfflineSafe(params: {
  ownerUsername: string;
  storeName: string;
  storeCode: string;
  items: Array<{
    nama_penerima: string;
    no_telp: string;
    alamat: string;
    keterangan?: string;
    jasa_kirim?: string;
  }>;
}): Promise<{ success: boolean; savedCount: number; offlineQueued: boolean; message: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return enqueueStoreLabelAddressesOutboxAsync(params);
  }

  try {
    const res = await saveStoreLabelAddressesBatch(params);
    if (!res.success && isLikelyOfflineOrNetworkError(res.message)) {
      return enqueueStoreLabelAddressesOutboxAsync(params);
    }
    if (res.success) {
      // Hapus entri yang sama dari address outbox bila sebelumnya antre offline
      const ownerKey = normalizeOwnerUsername(params.ownerUsername);
      const aMap = await getPendingStoreLabelAddressOutboxMapAsync();
      const savedKeys = new Set(
        (params.items || []).map(
          (it) =>
            `${String(it.nama_penerima || '').trim().toLowerCase()}||${String(it.alamat || '').trim().toLowerCase()}`
        )
      );
      let changed = false;
      for (const [id, queued] of aMap.entries()) {
        if (queued.owner_username !== ownerKey) continue;
        const k = `${queued.nama_penerima.toLowerCase()}||${queued.alamat.toLowerCase()}`;
        if (savedKeys.has(k)) {
          aMap.delete(id);
          changed = true;
        }
      }
      if (changed) {
        await setLocalDbMeta(
          STORE_LABEL_ADDR_OUTBOX_IDB_KEY,
          sortByCreatedDesc(Array.from(aMap.values()))
        );
        await refreshStoreLabelOutboxMirrorAsync();
        dispatchStoreLabelOfflineEvent();
      }
    }
    return { ...res, offlineQueued: false };
  } catch (err) {
    if (isLikelyOfflineOrNetworkError(err)) {
      return enqueueStoreLabelAddressesOutboxAsync(params);
    }
    return {
      success: false,
      savedCount: 0,
      offlineQueued: false,
      message: (err as any)?.message || 'Gagal menyimpan alamat Auto-Fill.',
    };
  }
}

export async function syncPendingStoreLabelOfflineOutbox(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const { historyIds, addressIds } = await refreshStoreLabelOutboxMirrorAsync();
    return { synced: 0, failed: 0, remaining: historyIds.length + addressIds.length };
  }

  if (inflightStoreLabelOutboxSync) {
    return inflightStoreLabelOutboxSync;
  }

  const run = (async () => {
    let synced = 0;
    let failed = 0;

    // 1. Sinkronkan seluruh histori label dalam 1 batch upsert
    const hMap = await getPendingStoreLabelHistoryOutboxMapAsync();
    if (hMap.size > 0) {
      const pendingHist = sortByCreatedDesc(Array.from(hMap.values()));
      try {
        await saveStoreLabelPaketBatch(pendingHist);
        synced += pendingHist.length;
        for (const r of pendingHist) {
          hMap.delete(r.id);
        }
      } catch (err) {
        console.warn('[StoreServices] Sync offline histori label paket gagal:', err);
        failed += pendingHist.length;
      }
      await setLocalDbMeta(
        STORE_LABEL_HISTORY_OUTBOX_IDB_KEY,
        sortByCreatedDesc(Array.from(hMap.values()))
      );
    }

    // 2. Sinkronkan alamat Auto-Fill dikelompokkan per owner_username
    const aMap = await getPendingStoreLabelAddressOutboxMapAsync();
    if (aMap.size > 0) {
      const byOwner = new Map<string, StoreLabelAddressRecord[]>();
      for (const rec of aMap.values()) {
        const list = byOwner.get(rec.owner_username) || [];
        list.push(rec);
        byOwner.set(rec.owner_username, list);
      }
      for (const [ownerKey, list] of byOwner.entries()) {
        try {
          const res = await saveStoreLabelAddressesBatch({
            ownerUsername: ownerKey,
            storeName: list[0]?.store_name || '',
            storeCode: list[0]?.store_code || '',
            items: list.map((a) => ({
              nama_penerima: a.nama_penerima,
              no_telp: a.no_telp,
              alamat: a.alamat,
              keterangan: a.keterangan,
              jasa_kirim: a.jasa_kirim,
            })),
          });
          if (res.success) {
            synced += list.length;
            for (const a of list) {
              aMap.delete(a.id);
            }
          } else {
            failed += list.length;
          }
        } catch (err) {
          console.warn('[StoreServices] Sync offline alamat label gagal:', err);
          failed += list.length;
        }
      }
      await setLocalDbMeta(
        STORE_LABEL_ADDR_OUTBOX_IDB_KEY,
        sortByCreatedDesc(Array.from(aMap.values()))
      );
    }

    writeStoreLabelOutboxIdsMirror(Array.from(hMap.keys()), Array.from(aMap.keys()));
    dispatchStoreLabelOfflineEvent();
    return { synced, failed, remaining: hMap.size + aMap.size };
  })();

  inflightStoreLabelOutboxSync = run;
  try {
    return await run;
  } finally {
    if (inflightStoreLabelOutboxSync === run) {
      inflightStoreLabelOutboxSync = null;
    }
  }
}
