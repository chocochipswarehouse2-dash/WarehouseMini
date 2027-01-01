/**
 * WMS Live Chat & Multi-User Discussion Room Service
 *
 * Architecture:
 * 1. Tier 1 (Permanent Device Storage): IndexedDB ('wms_live_chat_idb_v1') keeps 100% of historical messages locally (0 Egress).
 * 2. Tier 2 (Zero-Setup Cloud Hot Store): Uses existing 'public.wms_system_docs' table in Supabase (no new table required).
 * 3. Tier 3 (Google Drive CDN via GAS): Attachments are compressed client-side & uploaded to Google Drive (0 byte in Supabase).
 *    Old message batches (>150 msgs/room) are archived to Google Drive so history is never lost while keeping Supabase < 1 MB.
 * 4. Real-Time Engine: Supabase Realtime Presence (online users & typing) + Broadcast (instant messaging, read receipts ✓✓, edit/delete).
 * 5. Accountability Rules: Messages can only be edited or deleted by sender within 5 minutes AND before any other user reads them (✓).
 */

import { UserSession, WmsUser } from '../types';
import { getSupabaseClient, supabaseFetch, fetchWmsUsersFromSupabase } from './supabase';
import { uploadImageToGdrive } from './gdriveUpload';
import { isSuperadmin, isStoreAccountSession } from './permissions';
import { getUserPersonName } from '../utils/userResolver';
import { getFullStoreName } from './gasManualShipment';
import { getStoreCode } from '../utils/transactionGenerator';
import { playNewTaskChime, vibrateDevice } from './audio';
import {
  showPushNotification,
  loadPersistedNotifiedOrderIds,
  savePersistedNotifiedOrderIds,
  syncNotifiedOrdersToServiceWorker,
} from './pushNotification';

export type ChatContextTagType = 'SKU' | 'SJ' | 'ORDER' | 'RETUR';

export interface ChatContextTag {
  type: ChatContextTagType;
  code: string;
  label?: string;
}

export interface ChatReadReceipt {
  username: string;
  name: string;
  read_at: string;
}

export interface ChatReplyQuote {
  id: string;
  sender_username: string;
  sender_name: string;
  text: string;
  attachment_url?: string;
}

export interface ChatOrderContext {
  order_id: string;
  store_name?: string;
  customer_name?: string;
  items_summary?: string;
  total_pcs?: number;
  status?: string;
  no_resi?: string;
  // Interactive action card fields (backwards-compatible optional metadata)
  action_type?: 'store_kirim_gudang_reminder';
  target_store?: string;
  items_detail?: Array<{
    sku: string;
    nama_produk: string;
    size?: string;
    qty: number;
  }>;
  action_confirmed_at?: string;
  action_confirmed_by?: string;
  action_confirmed_kurir?: string;
  action_confirmed_resi?: string;
}

export interface ChatMessage {
  id: string;
  room_id: string;
  sender_username: string;
  sender_name: string;
  sender_role: string;
  sender_store?: string;
  text: string;
  attachment_url?: string; // Strict Google Drive CDN link (https://lh3.googleusercontent.com/d/...)
  context_tags?: ChatContextTag[];
  order_context?: ChatOrderContext;
  mentions?: string[];
  reply_to?: ChatReplyQuote;
  created_at: string;
  read_by: ChatReadReceipt[];
  is_edited?: boolean;
  edited_at?: string;
  is_deleted?: boolean;
  deleted_at?: string;
  deleted_by?: string;
  is_system_update?: boolean;
  system_event_type?: string;
  actor_name?: string;
  reactions?: Record<string, string[]>; // emoji -> array of lowercase usernames
}

export interface ChatParticipantProfile {
  username: string;
  name: string;
  role: string;
  store_name?: string;
}

export interface ChatRoom {
  id: string;
  type: 'direct' | 'group';
  name: string;
  topic?: string;
  theme_color?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'purple';
  participants: string[]; // lowercase usernames
  participant_profiles: Record<string, ChatParticipantProfile>;
  created_by: string;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
  last_message_id?: string;
  last_message_text?: string;
  last_message_sender?: string;
  last_message_sender_name?: string;
  last_message_at?: string;
  unread_by?: string[]; // lowercase usernames who have not read the latest messages
  unread_counts?: Record<string, number>; // per-user unread count
  archive_urls?: string[]; // Google Drive cold archive URLs for >150 historical messages
  system_group_kind?: 'store_ops';
  store_code?: string;
  store_name?: string;
}

export interface OnlineUserPresence {
  username: string;
  name: string;
  role: string;
  store_name?: string;
  online_at: string;
  active_page?: string;
  typing_room_id?: string | null;
}

export const WAREHOUSE_OPS_CORE_ACCOUNTS = ['warehouse', 'chocoadm'] as const;
const STORE_ACCOUNT_USERNAME_ALIASES: Record<string, string> = {
  lvt: 'chocolvl',
  lvl: 'chocolvl',
};

export const EDIT_DELETE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const HOT_MESSAGE_LIMIT_PER_ROOM = 150;
const ARCHIVE_BATCH_SIZE = 50;

const ROOMS_INDEX_DOC_KEY = 'wms_chat_rooms_index_v1';
const ROOMS_TOMBSTONE_DOC_KEY = 'wms_chat_deleted_rooms_v1';
const ROOM_MSGS_DOC_PREFIX = 'wms_chat_room_msgs_';
const LOCAL_TOMBSTONES_STORAGE_KEY = 'wms_chat_deleted_rooms_cache_v1';

const IDB_NAME = 'wms_live_chat_idb_v1';
const IDB_VERSION = 1;
const STORE_ROOMS = 'chat_rooms';
const STORE_MESSAGES = 'chat_messages'; // keyed by room_id -> ChatMessage[]

function loadLocalDeletedTombstones(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_TOMBSTONES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalDeletedTombstones(map: Record<string, string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_TOMBSTONES_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function isSelfDirectRoom(room: ChatRoom | null | undefined): boolean {
  if (!room || !room.id) return true;
  if (room.type !== 'direct') return false;
  if (/^direct_([a-z0-9_-]+)_\1$/i.test(room.id)) return true;
  const uniqueParticipants = new Set(
    (Array.isArray(room.participants) ? room.participants : [])
      .map((p) => String(p || '').trim().toLowerCase())
      .filter(Boolean)
  );
  return uniqueParticipants.size < 2;
}

export function isProtectedStoreOpsGroup(room: ChatRoom | null | undefined): boolean {
  if (!room || room.type !== 'group') return false;
  if (room.system_group_kind === 'store_ops') return true;
  const id = String(room.id || '').trim().toLowerCase();
  const name = String(room.name || '').trim().toLowerCase();
  return id.startsWith('group_ops_') || name.startsWith('[ms & alter]');
}

/**
 * Filter notifikasi Live Chat Store Ops (Manual Shipment & Alteration).
 * Aturan bisnis:
 * 1. Pesan yang dikirim oleh sisi Warehouse/Admin WH (sender = @warehouse / @chocoadm) ditujukan ke Store.
 *    Akun Warehouse/Admin WH TIDAK PERLU mendapatkan notifikasi pop-up/suara/push atas pesanan/pesan keluar tersebut.
 * 2. Sebaliknya, ketika Store mengirim pesan / form order baru masuk dari Store ke Warehouse/Admin,
 *    Warehouse/Admin WAJIB mendapatkan notifikasi pesan masuk.
 * 3. Store penerima (bukan sender) tetap wajib mendapatkan notifikasi pesan masuk dari Warehouse/Admin.
 */
export function shouldNotifyUserForStoreOpsMessage(
  room: ChatRoom,
  senderUsername: string,
  recipientUsername: string,
  recipientSession?: UserSession | null,
  senderSession?: UserSession | null
): boolean {
  const senderLower = String(senderUsername || '').trim().toLowerCase();
  const recipientLower = String(recipientUsername || '').trim().toLowerCase();

  // Pesan yang dikirim oleh diri sendiri TIDAK pernah memunculkan notifikasi / unread / bubble
  if (senderLower && recipientLower && senderLower === recipientLower) {
    return false;
  }

  if (!isProtectedStoreOpsGroup(room)) {
    return true;
  }

  const isKnownWarehouseUsername = (u: string): boolean =>
    WAREHOUSE_OPS_CORE_ACCOUNTS.includes(u as any) ||
    u === 'warehouse' ||
    u === 'chocoadm' ||
    u === 'admwh' ||
    u.startsWith('chococs');

  const isSenderWarehouse =
    isKnownWarehouseUsername(senderLower) ||
    (senderSession ? !isStoreAccountSession(senderSession) : false);

  const isRecipientWarehouse =
    isKnownWarehouseUsername(recipientLower) ||
    (recipientSession ? !isStoreAccountSession(recipientSession) : false);

  // Jika pengirim berasal dari sisi Warehouse/Admin WH/CS dan penerimanya juga akun Warehouse/Admin WH/CS,
  // skip notifikasi & unread (Warehouse/Admin tidak perlu bubble/notif atas pesan keluar ke Store)
  if (isSenderWarehouse && isRecipientWarehouse) {
    return false;
  }

  return true;
}

export function isRoomDeletedByTombstone(
  room: ChatRoom | null | undefined,
  tombstones: Record<string, string>
): boolean {
  if (!room || !room.id) return true;
  if (isSelfDirectRoom(room)) return true;
  const deletedAtIso = tombstones[room.id];
  if (!deletedAtIso) return false;
  const deletedMs = new Date(deletedAtIso).getTime();
  if (!Number.isFinite(deletedMs) || deletedMs <= 0) return false;
  const createdMs = room.created_at ? new Date(room.created_at).getTime() : 0;
  // If the room was created BEFORE or AT the deletion timestamp, it is deleted.
  // If a direct room was re-created AFTER the deletion timestamp, it is valid.
  return !Number.isFinite(createdMs) || createdMs <= deletedMs;
}

// =============================================================================
// TIER 1: PERMANENT LOCAL INDEXED-DB STORAGE (0 EGRESS FOR OLD HISTORY)
// =============================================================================

function openChatIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ROOMS)) {
        db.createObjectStore(STORE_ROOMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        db.createObjectStore(STORE_MESSAGES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetRooms(): Promise<ChatRoom[]> {
  try {
    const db = await openChatIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_ROOMS, 'readonly');
      const req = tx.objectStore(STORE_ROOMS).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbSaveRooms(rooms: ChatRoom[]): Promise<void> {
  try {
    const db = await openChatIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_ROOMS, 'readwrite');
      const store = tx.objectStore(STORE_ROOMS);
      for (const r of rooms) {
        store.put(r);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

/**
 * Authoritatively reconciles IndexedDB rooms with the server's active rooms list.
 * Any room present in local IndexedDB that is no longer in `authoritativeRooms`
 * is purged from both STORE_ROOMS and STORE_MESSAGES so deleted chats never resurrect on other devices.
 */
async function idbReconcileAuthoritativeRooms(
  authoritativeRooms: ChatRoom[],
  tombstones: Record<string, string> = {}
): Promise<string[]> {
  const purgedRoomIds: string[] = [];
  try {
    const db = await openChatIdb();
    const existingRooms = await idbGetRooms();
    const validIds = new Set(authoritativeRooms.map((r) => r.id));

    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_ROOMS, STORE_MESSAGES], 'readwrite');
      const roomStore = tx.objectStore(STORE_ROOMS);
      const msgStore = tx.objectStore(STORE_MESSAGES);

      for (const oldRoom of existingRooms) {
        if (!oldRoom?.id) continue;
        if (!validIds.has(oldRoom.id) || isRoomDeletedByTombstone(oldRoom, tombstones)) {
          roomStore.delete(oldRoom.id);
          msgStore.delete(oldRoom.id);
          purgedRoomIds.push(oldRoom.id);
        }
      }

      for (const r of authoritativeRooms) {
        if (r?.id && !isRoomDeletedByTombstone(r, tombstones)) {
          roomStore.put(r);
        }
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
  return purgedRoomIds;
}

async function idbDeleteRoom(roomId: string): Promise<void> {
  try {
    const db = await openChatIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_ROOMS, STORE_MESSAGES], 'readwrite');
      tx.objectStore(STORE_ROOMS).delete(roomId);
      tx.objectStore(STORE_MESSAGES).delete(roomId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

async function idbGetRoomMessages(roomId: string): Promise<ChatMessage[]> {
  try {
    const db = await openChatIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_MESSAGES, 'readonly');
      const req = tx.objectStore(STORE_MESSAGES).get(roomId);
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbSaveRoomMessages(roomId: string, messages: ChatMessage[]): Promise<void> {
  try {
    const db = await openChatIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MESSAGES, 'readwrite');
      tx.objectStore(STORE_MESSAGES).put(messages, roomId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

/**
 * Merges two message arrays idempotently by message ID, preserving chronological order
 * and keeping all permanent historical messages stored on the device.
 */
function mergeMessagesIdempotent(
  existing: ChatMessage[],
  incoming: ChatMessage[],
  minCreatedAtMs = 0
): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const m of existing) {
    if (!m || !m.id) continue;
    if (minCreatedAtMs > 0) {
      const ms = new Date(m.created_at).getTime();
      if (Number.isFinite(ms) && ms <= minCreatedAtMs) continue;
    }
    map.set(m.id, m);
  }
  for (const m of incoming) {
    if (!m || !m.id) continue;
    if (minCreatedAtMs > 0) {
      const ms = new Date(m.created_at).getTime();
      if (Number.isFinite(ms) && ms <= minCreatedAtMs) continue;
    }
    const prev = map.get(m.id);
    if (!prev) {
      map.set(m.id, m);
    } else {
      // Merge read_by receipts and take newest edit/delete flags
      const readMap = new Map<string, ChatReadReceipt>();
      for (const r of prev.read_by || []) {
        if (r?.username) readMap.set(r.username.toLowerCase(), r);
      }
      for (const r of m.read_by || []) {
        if (r?.username) readMap.set(r.username.toLowerCase(), r);
      }
      const isDeleted = Boolean(prev.is_deleted || m.is_deleted);
      map.set(m.id, {
        ...prev,
        ...m,
        text: isDeleted ? '' : (m.text ?? prev.text),
        attachment_url: isDeleted ? undefined : (m.attachment_url ?? prev.attachment_url),
        context_tags: isDeleted ? undefined : (m.context_tags ?? prev.context_tags),
        order_context: isDeleted
          ? undefined
          : m.order_context && prev.order_context
          ? {
              ...prev.order_context,
              ...m.order_context,
              action_confirmed_at: m.order_context.action_confirmed_at || prev.order_context.action_confirmed_at,
              action_confirmed_by: m.order_context.action_confirmed_by || prev.order_context.action_confirmed_by,
              action_confirmed_kurir: m.order_context.action_confirmed_kurir || prev.order_context.action_confirmed_kurir,
              action_confirmed_resi: m.order_context.action_confirmed_resi || prev.order_context.action_confirmed_resi,
            }
          : (m.order_context ?? prev.order_context),
        reactions: isDeleted ? undefined : (m.reactions ?? prev.reactions),
        read_by: Array.from(readMap.values()),
        is_edited: Boolean(prev.is_edited || m.is_edited),
        is_deleted: isDeleted,
        deleted_at: m.deleted_at || prev.deleted_at,
        deleted_by: m.deleted_by || prev.deleted_by,
      });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

// =============================================================================
// TIER 2: ZERO-SETUP SUPABASE wms_system_docs PERSISTENCE
// =============================================================================

interface SystemDocFetchResult<T> {
  ok: boolean;
  exists: boolean;
  data: T | null;
  updatedAt?: string;
  sectionId?: string;
}

async function fetchSystemDocJsonDetailed<T>(docKey: string): Promise<SystemDocFetchResult<T>> {
  try {
    const rawKey = String(docKey || '').trim();
    const cleanKey = encodeURIComponent(rawKey);
    if (!cleanKey) return { ok: false, exists: false, data: null };
    const rows = await supabaseFetch<Array<{ section_id?: string; doc_key?: string; content: any; updated_at?: string }>>(
      'wms_system_docs',
      'GET',
      null,
      `select=section_id,doc_key,content,updated_at&or=(section_id.eq.${cleanKey},doc_key.eq.${cleanKey})&limit=5`
    );
    if (!Array.isArray(rows)) {
      return { ok: false, exists: false, data: null };
    }
    if (rows.length === 0) {
      return { ok: true, exists: false, data: null };
    }
    const matched = rows.find((r) => r && (r.section_id === rawKey || r.doc_key === rawKey));
    if (!matched) {
      return { ok: true, exists: false, data: null };
    }
    if (matched.content === undefined || matched.content === null) {
      return {
        ok: true,
        exists: true,
        data: null,
        updatedAt: matched.updated_at,
        sectionId: matched.section_id || rawKey,
      };
    }
    const raw = matched.content;
    if (typeof raw === 'string') {
      try {
        return {
          ok: true,
          exists: true,
          data: JSON.parse(raw) as T,
          updatedAt: matched.updated_at,
          sectionId: matched.section_id || rawKey,
        };
      } catch (parseErr) {
        console.warn(`[LiveChat] fetchSystemDocJsonDetailed(${docKey}) JSON parse error:`, parseErr);
        return {
          ok: false,
          exists: true,
          data: null,
          updatedAt: matched.updated_at,
          sectionId: matched.section_id || rawKey,
        };
      }
    }
    return {
      ok: true,
      exists: true,
      data: raw as T,
      updatedAt: matched.updated_at,
      sectionId: matched.section_id || rawKey,
    };
  } catch (err) {
    console.warn(`[LiveChat] fetchSystemDocJson(${docKey}) warning:`, err);
    return { ok: false, exists: false, data: null };
  }
}

async function fetchSystemDocJson<T>(docKey: string): Promise<T | null> {
  const res = await fetchSystemDocJsonDetailed<T>(docKey);
  return res.data;
}

async function patchSystemDocIfUnchanged(
  sectionId: string,
  expectedUpdatedAt: string,
  content: any
): Promise<'updated' | 'conflict' | 'error'> {
  try {
    const query = `section_id=eq.${encodeURIComponent(sectionId)}&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}`;
    const rows = await supabaseFetch<Array<{ section_id?: string; updated_at?: string }>>(
      'wms_system_docs',
      'PATCH',
      {
        doc_key: sectionId,
        content,
        updated_at: new Date().toISOString(),
      },
      query,
      true
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return 'updated';
    }
    return 'conflict';
  } catch (err) {
    console.warn(`[LiveChat] patchSystemDocIfUnchanged(${sectionId}) warning:`, err);
    return 'error';
  }
}

async function saveSystemDocJson(docKey: string, content: any): Promise<boolean> {
  try {
    const payload = {
      section_id: docKey,
      doc_key: docKey,
      content,
      updated_at: new Date().toISOString(),
    };
    await supabaseFetch(
      'wms_system_docs',
      'POST',
      payload,
      'on_conflict=section_id',
      false
    );
    return true;
  } catch (err) {
    console.warn(`[LiveChat] saveSystemDocJson(${docKey}) warning:`, err);
    return false;
  }
}

// =============================================================================
// 5-MINUTE & READ RECEIPT (✓ / ✓✓) ACCOUNTABILITY RULES
// =============================================================================

export function hasOtherUserReadMessage(msg: ChatMessage, senderUsername?: string): boolean {
  const senderLower = String(senderUsername || msg.sender_username || '').trim().toLowerCase();
  if (!Array.isArray(msg.read_by)) return false;
  return msg.read_by.some((r) => String(r.username || '').trim().toLowerCase() !== senderLower);
}

export function canModifyMessage(
  msg: ChatMessage,
  currentUsername: string
): {
  allowed: boolean;
  reason?: string;
  remainingSeconds: number;
  isReadByOthers: boolean;
} {
  const me = String(currentUsername || '').trim().toLowerCase();
  const sender = String(msg.sender_username || '').trim().toLowerCase();

  if (!me || me !== sender) {
    return {
      allowed: false,
      reason: 'Hanya pengirim pesan yang dapat mengubah/menghapus pesan ini.',
      remainingSeconds: 0,
      isReadByOthers: false,
    };
  }

  if (msg.is_deleted) {
    return {
      allowed: false,
      reason: 'Pesan ini sudah dihapus.',
      remainingSeconds: 0,
      isReadByOthers: false,
    };
  }

  if (msg.is_system_update) {
    return {
      allowed: false,
      reason: 'Pesan update otomatis sistem WMS terkunci untuk integritas audit.',
      remainingSeconds: 0,
      isReadByOthers: false,
    };
  }

  const isReadByOthers = hasOtherUserReadMessage(msg, sender);
  if (isReadByOthers) {
    return {
      allowed: false,
      reason: 'Terkunci: Pesan sudah dibaca (✓✓) oleh penerima sehingga tidak dapat diedit atau dihapus.',
      remainingSeconds: 0,
      isReadByOthers: true,
    };
  }

  const createdMs = new Date(msg.created_at).getTime();
  const elapsedMs = Date.now() - (Number.isFinite(createdMs) ? createdMs : 0);
  const remainingMs = Math.max(0, EDIT_DELETE_WINDOW_MS - elapsedMs);
  const remainingSeconds = Math.ceil(remainingMs / 1000);

  if (remainingMs <= 0) {
    return {
      allowed: false,
      reason: 'Terkunci: Batas waktu edit/hapus 5 menit telah berakhir.',
      remainingSeconds: 0,
      isReadByOthers: false,
    };
  }

  return {
    allowed: true,
    remainingSeconds,
    isReadByOthers: false,
  };
}

// =============================================================================
// CLIENT-SIDE IMAGE COMPRESSION + GOOGLE DRIVE UPLOAD (0 BYTE IN SUPABASE)
// =============================================================================

export async function compressAndUploadChatImage(
  fileOrDataUrl: File | Blob | string,
  senderUsername: string
): Promise<{ success: boolean; url: string; error?: string }> {
  try {
    const compressedDataUrl = await new Promise<string>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1024;
        let width = img.width || 800;
        let height = img.height || 600;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context tidak tersedia'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.74));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar'));

      if (typeof fileOrDataUrl === 'string') {
        img.src = fileOrDataUrl;
      } else {
        const reader = new FileReader();
        reader.onload = () => {
          img.src = String(reader.result || '');
        };
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(fileOrDataUrl);
      }
    });

    const cleanUser = String(senderUsername || 'user').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `Chat_${cleanUser}_${Date.now()}.jpg`;
    const uploadRes = await uploadImageToGdrive(compressedDataUrl, filename);

    if (!uploadRes.success || !uploadRes.url || uploadRes.url.startsWith('data:')) {
      return {
        success: false,
        url: '',
        error:
          uploadRes.error ||
          'Gagal mengunggah foto ke Google Drive (GAS). Pastikan koneksi Google Drive aktif di Pengaturan.',
      };
    }

    return {
      success: true,
      url: uploadRes.url,
    };
  } catch (err: any) {
    return {
      success: false,
      url: '',
      error: err?.message || 'Gagal memproses foto lampiran',
    };
  }
}

// =============================================================================
// LIVE CHAT STATE MANAGER (SINGLETON)
// =============================================================================

export interface LiveChatState {
  rooms: ChatRoom[];
  activeRoomId: string | null;
  messagesByRoom: Record<string, ChatMessage[]>;
  onlineUsers: Record<string, OnlineUserPresence>;
  allUsersDirectory: ChatParticipantProfile[];
  totalUnreadCount: number;
  isLoadingRooms: boolean;
  isLoadingMessages: boolean;
  isFloatingOpen: boolean;
  incomingToastMessage: {
    message: ChatMessage;
    room: ChatRoom;
  } | null;
}

export type ChatPresenceUser = OnlineUserPresence;

type ChatStateListener = (state: LiveChatState) => void;
type IncomingMessageListener = (room: ChatRoom, message: ChatMessage) => void;

class LiveChatManager {
  private state: LiveChatState = {
    rooms: [],
    activeRoomId: null,
    messagesByRoom: {},
    onlineUsers: {},
    allUsersDirectory: [],
    totalUnreadCount: 0,
    isLoadingRooms: false,
    isLoadingMessages: false,
    isFloatingOpen: false,
    incomingToastMessage: null,
  };

  private listeners = new Set<ChatStateListener>();
  private incomingListeners = new Set<IncomingMessageListener>();
  private currentSession: UserSession | null = null;
  private channel: any = null;
  private crossTabChannel: BroadcastChannel | null = null;
  private clientInstanceId = `inst_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  private deletedRoomTombstones: Record<string, string> = loadLocalDeletedTombstones();
  private pendingUpsertRooms = new Map<string, ChatRoom>();
  private recentlyUpsertedRooms = new Map<string, { room: ChatRoom; expiresAt: number }>();
  private roomIndexWriteQueue: Promise<any> = Promise.resolve();
  private initializedForUser: string | null = null;
  private typingTimeout: any = null;
  private directoryLoadedAt = 0;
  private notifiedMessageIds = new Set<string>(loadPersistedNotifiedOrderIds());
  private hasSeededUnread = false;
  private syncTimer: any = null;
  private swListenerBound = false;
  private lastServerRoomsUpdatedAt = '';
  private lastServerTombstonesUpdatedAt = '';
  private lastWatermarkSyncAt = 0;
  private lastPresenceTrackAt = 0;
  private roomsSyncInFlight: Promise<ChatRoom[]> | null = null;

  public subscribe(listener: ChatStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeIncomingMessage(listener: IncomingMessageListener): () => void {
    this.incomingListeners.add(listener);
    return () => {
      this.incomingListeners.delete(listener);
    };
  }

  public getTotalUnreadCount(): number {
    return this.state.totalUnreadCount || 0;
  }

  public getOnlineUsers(): OnlineUserPresence[] {
    return Object.values(this.state.onlineUsers || {});
  }

  public getVisibleRooms(): ChatRoom[] {
    return [...this.state.rooms];
  }

  public setActivePage(activePage?: string): void {
    this.trackPresence(activePage);
  }

  public teardown(): void {
    void this.initForSession(null);
  }

  public async syncRoomsIndexFromCloud(): Promise<ChatRoom[]> {
    return this.syncRoomsFromServer();
  }

  public getSnapshot(): LiveChatState {
    return {
      ...this.state,
      rooms: [...this.state.rooms],
      messagesByRoom: { ...this.state.messagesByRoom },
      onlineUsers: { ...this.state.onlineUsers },
      allUsersDirectory: [...this.state.allUsersDirectory],
    };
  }

  private notify() {
    this.recalculateUnreadCount();
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  public getRoomUnreadCount(room: ChatRoom, username?: string): number {
    const me = String(username || this.currentSession?.username || '').trim().toLowerCase();
    if (!me || !this.isUserInRoom(room, me)) return 0;

    const lastSender = String(room.last_message_sender || '').trim().toLowerCase();
    // Pesan terakhir dikirim oleh diri sendiri -> tidak dihitung unread / tidak memunculkan bubble
    if (lastSender && lastSender === me) {
      return 0;
    }
    // Grup Store Ops ([MS & Alter]): pesan keluar dari sisi Warehouse/Admin ke Store tidak dihitung unread bagi akun Warehouse/Admin
    if (lastSender && !shouldNotifyUserForStoreOpsMessage(room, lastSender, me, this.currentSession)) {
      return 0;
    }

    const count = room.unread_counts?.[me];
    if (typeof count === 'number' && count > 0) {
      return count;
    }
    if (Array.isArray(room.unread_by) && room.unread_by.some((u) => String(u || '').toLowerCase() === me)) {
      return 1;
    }
    return 0;
  }

  private recalculateUnreadCount() {
    const me = String(this.currentSession?.username || '').trim().toLowerCase();
    if (!me) {
      this.state.totalUnreadCount = 0;
      return;
    }
    let total = 0;
    for (const r of this.state.rooms) {
      total += this.getRoomUnreadCount(r, me);
    }
    this.state.totalUnreadCount = total;
    this.syncAppBadge(total);
  }

  private lastBadgeCount = -1;

  /** Badge angka di ikon aplikasi (PWA Android/iPhone terpasang/PC) bila didukung browser */
  private syncAppBadge(count: number) {
    if (count === this.lastBadgeCount) return;
    this.lastBadgeCount = count;
    try {
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (!nav) return;
      if (count > 0 && typeof nav.setAppBadge === 'function') {
        void nav.setAppBadge(count).catch(() => {});
      } else if (count === 0 && typeof nav.clearAppBadge === 'function') {
        void nav.clearAppBadge().catch(() => {});
      }
    } catch {}
  }

  public isUserInRoom(room: ChatRoom, username?: string): boolean {
    if (!room || isSelfDirectRoom(room)) return false;
    const u = String(username || this.currentSession?.username || '').trim().toLowerCase();
    if (!u) return false;
    // System Store Ops groups strictly enforce explicit participants list (@warehouse, @chocoadm, 1 related store)
    if (room.system_group_kind === 'store_ops') {
      return Array.isArray(room.participants) && room.participants.some((p) => p.toLowerCase() === u);
    }
    // Defensive check: Group creator is ALWAYS considered a member of their created group room
    if (room.type === 'group' && String(room.created_by || '').trim().toLowerCase() === u) {
      return true;
    }
    return Array.isArray(room.participants) && room.participants.some((p) => p.toLowerCase() === u);
  }

  public setFloatingOpen(open: boolean) {
    this.state.isFloatingOpen = open;
    if (open && this.state.activeRoomId) {
      void this.markRoomAsRead(this.state.activeRoomId);
    }
    this.notify();
  }

  public pendingOrderContext: ChatOrderContext | null = null;

  public setPendingOrderContext(ctx: ChatOrderContext | null) {
    this.pendingOrderContext = ctx;
    this.notify();
  }

  /**
   * Shopee-Style "Chat Toko / Chat Gudang (Tanya Pesanan)":
   * Opens direct chat with Store (for Admin/Warehouse/CS) or Warehouse (for Store) and attaches order context
   */
  public async openOrderChat(orderData: ChatOrderContext): Promise<void> {
    if (!this.currentSession?.username) {
      console.warn('[LiveChat] Cannot open order chat: session not found');
      return;
    }
    if (this.state.allUsersDirectory.length === 0) {
      await this.refreshUsersDirectory();
    }

    const me = this.currentSession.username.trim().toLowerCase();
    const isWarehouseSide =
      me === 'warehouse' ||
      me === 'admwh' ||
      me === 'chocoadm' ||
      !isStoreAccountSession(this.currentSession);

    let targetProfile: ChatParticipantProfile | undefined;

    if (isWarehouseSide) {
      const storeHint = String(orderData.store_name || '').trim().toLowerCase();
      // Extract store code from order_id e.g. MSGAIA-261126-V9R6 -> gaia -> chocogaia
      const codeMatch = String(orderData.order_id || '').match(/^(?:MS|ALT|AL|RTR)([A-Z]{2,6})[-_]/i);
      const storeCode = codeMatch ? codeMatch[1].toLowerCase() : '';
      const candidateUsername = storeCode ? `choco${storeCode}` : '';

      const resolvedStore = await this.resolveStoreAccountForGroup(
        orderData.store_name || storeCode,
        storeCode || undefined
      );
      if (resolvedStore?.storeProfile && resolvedStore.storeProfile.username.toLowerCase() !== me) {
        targetProfile = resolvedStore.storeProfile;
      }

      if (!targetProfile) {
        targetProfile = this.state.allUsersDirectory.find((u) => {
          const uLower = u.username.toLowerCase();
          if (uLower === me) return false;
          if (candidateUsername && uLower === candidateUsername) return true;
          if (storeHint) {
            if (uLower === storeHint || uLower === storeHint.replace(/\s+/g, '_')) return true;
            if (u.name.toLowerCase() === storeHint || u.name.toLowerCase().includes(storeHint)) return true;
            if (u.store_name && u.store_name.toLowerCase() === storeHint) return true;
          }
          return false;
        });
      }

      if (!targetProfile && candidateUsername && candidateUsername !== me) {
        targetProfile = {
          username: candidateUsername,
          name: orderData.store_name || candidateUsername.toUpperCase(),
          role: 'Store',
          store_name: orderData.store_name,
        };
      }
    } else {
      targetProfile =
        this.state.allUsersDirectory.find((u) => u.username.toLowerCase() === 'warehouse') || {
          username: 'warehouse',
          name: 'Warehouse (Gudang Pusat)',
          role: 'Superadmin',
        };
    }

    this.pendingOrderContext = orderData;
    this.setFloatingOpen(true);

    if (!targetProfile || targetProfile.username.toLowerCase() === me) {
      // Do NOT create a self-chat room if store target could not be resolved; just open Live Chat
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('wms_navigate_page', { detail: { page: 'live_chat' } })
        );
      }
      return;
    }

    const room = await this.openOrCreateDirectRoom(targetProfile);
    if (room) {
      await this.selectRoom(room.id);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('wms_navigate_page', { detail: { page: 'live_chat' } })
        );
        window.dispatchEvent(
          new CustomEvent('wms_open_live_chat_room', {
            detail: { roomId: room.id, openFullPage: true },
          })
        );
        window.dispatchEvent(
          new CustomEvent('wms:open_order_chat', { detail: { roomId: room.id, orderData } })
        );
      }
    }
  }

  public dismissIncomingToast() {
    this.state.incomingToastMessage = null;
    this.notify();
  }

  /**
   * Initialize Realtime Presence + Broadcast + Local IndexedDB for the logged-in user
   */
  public async initForSession(session: UserSession | null, activePage?: string): Promise<void> {
    this.currentSession = session;
    const username = String(session?.username || '').trim().toLowerCase();

    if (!session || !username) {
      this.cleanupChannel();
      this.initializedForUser = null;
      this.state.rooms = [];
      this.state.activeRoomId = null;
      this.state.onlineUsers = {};
      this.state.totalUnreadCount = 0;
      this.notify();
      return;
    }

    if (this.initializedForUser === username && this.channel) {
      // Just update active_page presence if needed
      this.trackPresence(activePage);
      return;
    }

    this.initializedForUser = username;
    this.hasSeededUnread = false;
    this.deletedRoomTombstones = loadLocalDeletedTombstones();
    this.notifiedMessageIds = new Set<string>(loadPersistedNotifiedOrderIds());

    // 1. Load cached rooms from IndexedDB immediately (0 ms, 0 egress), filtering out any locally known deleted rooms
    const cachedRooms = await idbGetRooms();
    const myCachedRooms = cachedRooms
      .filter((r) => this.isUserInRoom(r, username) && !isRoomDeletedByTombstone(r, this.deletedRoomTombstones))
      .sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));

    if (myCachedRooms.length > 0) {
      this.state.rooms = myCachedRooms;
      this.notify();
    }

    // 2. Connect to Supabase Realtime Channel (Presence + Broadcast + wms_system_docs changes)
    this.setupRealtimeChannel(session, activePage);
    this.setupBackgroundSyncLoop();

    // 3. Load user directory and sync authoritative rooms index from wms_system_docs
    void this.refreshUsersDirectory();
    await this.syncRoomsFromServer(false);
    this.hasSeededUnread = true;
  }

  private setupBackgroundSyncLoop() {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    // Ultra-low-egress watermark fallback sync + Presence Heartbeat (every 10m; checks ~180B updated_at first -> 0 KB content if unchanged)
    this.syncTimer = setInterval(() => {
      if (this.currentSession?.username && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void this.syncRoomsIfChanged(true);
        this.trackPresence();
      }
    }, 600000);

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window && !this.crossTabChannel) {
      try {
        this.crossTabChannel = new BroadcastChannel('wms_live_chat_sync_v1');
        this.crossTabChannel.onmessage = (ev: MessageEvent) => {
          const data = ev.data;
          if (!data || data.clientInstanceId === this.clientInstanceId) return;
          if (data.type === 'ROOM_DELETED' && data.roomId) {
            void this.handleIncomingRoomDeleted(String(data.roomId), data.deletedAt);
          } else if (data.type === 'ROOM_UPSERTED' && data.room) {
            void this.handleIncomingRoomUpsert(data.room as ChatRoom);
          } else if (data.type === 'MESSAGE_UPDATED' && data.roomId && data.message) {
            void this.handleIncomingMessageUpdate(
              String(data.roomId),
              data.message as ChatMessage,
              data.room as ChatRoom | undefined
            );
          }
        };
      } catch {}
    }

    if (!this.swListenerBound && typeof window !== 'undefined') {
      this.swListenerBound = true;
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
          const data = event.data;
          if (!data || typeof data !== 'object') return;
          if (data.type === 'WMS_SW_ORDERS_NOTIFIED' && Array.isArray(data.notifiedIds)) {
            data.notifiedIds.forEach((id: string) => {
              if (id) this.notifiedMessageIds.add(String(id));
            });
          } else if (data.type === 'WMS_SW_CHAT_REPLIED') {
            void this.syncRoomsFromServer(false);
            if (data.roomId && this.state.activeRoomId === data.roomId) {
              void this.selectRoom(data.roomId);
            }
          }
        });
      }
      const handleWindowResume = () => {
        if (document.visibilityState !== 'visible' || !this.currentSession?.username) return;
        if (Date.now() - this.lastWatermarkSyncAt < 60_000) return;
        void this.syncRoomsIfChanged(true);
        this.trackPresence();
      };
      document.addEventListener('visibilitychange', handleWindowResume);
      window.addEventListener('focus', handleWindowResume);
    }
  }

  private getRoomSortTime(room: ChatRoom): number {
    const ts = room.last_message_at || room.updated_at || room.created_at;
    const ms = ts ? new Date(ts).getTime() : 0;
    return Number.isFinite(ms) ? ms : 0;
  }

  private getMinValidMessageTimeMs(roomId: string, room?: ChatRoom | null): number {
    let minMs = 0;
    const deletedIso = this.deletedRoomTombstones[roomId];
    if (deletedIso) {
      const dMs = new Date(deletedIso).getTime();
      if (Number.isFinite(dMs) && dMs > minMs) {
        minMs = dMs;
      }
    }
    const targetRoom = room || this.state.rooms.find((r) => r.id === roomId);
    if (targetRoom?.type === 'direct' && targetRoom.created_at && deletedIso) {
      // If a direct room was re-created after a previous deletion, any message prior to its new created_at is stale
      const cMs = new Date(targetRoom.created_at).getTime();
      if (Number.isFinite(cMs) && cMs > minMs) {
        minMs = cMs - 1000;
      }
    }
    return minMs;
  }

  private cleanupChannel() {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.crossTabChannel) {
      try {
        this.crossTabChannel.close();
      } catch {}
      this.crossTabChannel = null;
    }
    if (this.channel) {
      try {
        const client = getSupabaseClient();
        client.removeChannel(this.channel);
      } catch {}
      this.channel = null;
    }
  }

  private setupRealtimeChannel(session: UserSession, activePage?: string) {
    this.cleanupChannel();
    const username = String(session.username || '').trim().toLowerCase();
    if (!username) return;

    try {
      const client = getSupabaseClient();
      // CRITICAL: broadcast.self = true ensures that when the SAME account is logged in on both
      // Laptop and HP (sharing the same presence key `username`), broadcast events are always
      // delivered to all connected devices of that user. We filter out our own tab via clientInstanceId.
      const ch = client.channel('wms-live-chat-v1', {
        config: {
          presence: { key: username },
          broadcast: { self: true },
        },
      });

      ch.on('presence', { event: 'sync' }, () => {
        try {
          const rawState = ch.presenceState() || {};
          const nextOnline: Record<string, OnlineUserPresence> = {};
          for (const [key, presences] of Object.entries(rawState)) {
            const list = Array.isArray(presences) ? presences : [];
            if (list.length > 0) {
              const latest = list[list.length - 1] as any;
              const uKey = String(latest.username || key).trim().toLowerCase();
              nextOnline[uKey] = {
                username: uKey,
                name: latest.name || getUserPersonName(uKey) || uKey,
                role: latest.role || 'Operator',
                store_name: latest.store_name || undefined,
                online_at: latest.online_at || new Date().toISOString(),
                active_page: latest.active_page || undefined,
                typing_room_id: latest.typing_room_id || null,
              };
            }
          }
          this.state.onlineUsers = nextOnline;
          this.notify();
        } catch {}
      });

      // Broadcast Event 1: New Message
      ch.on('broadcast', { event: 'chat:new_message' }, (payload: any) => {
        const data = payload?.payload;
        if (!data || !data.message || !data.room) return;
        if (data.clientInstanceId && data.clientInstanceId === this.clientInstanceId) return;
        void this.handleIncomingBroadcastMessage(data.room as ChatRoom, data.message as ChatMessage);
      });

      // Broadcast Event 2: Message Edited or Deleted
      ch.on('broadcast', { event: 'chat:message_updated' }, (payload: any) => {
        const data = payload?.payload;
        if (!data || !data.message || !data.roomId) return;
        if (data.clientInstanceId && data.clientInstanceId === this.clientInstanceId) return;
        void this.handleIncomingMessageUpdate(
          String(data.roomId),
          data.message as ChatMessage,
          data.room as ChatRoom | undefined
        );
      });

      // Broadcast Event 3: Messages Read (✓✓)
      ch.on('broadcast', { event: 'chat:messages_read' }, (payload: any) => {
        const data = payload?.payload;
        if (!data || !data.roomId || !data.reader) return;
        if (data.clientInstanceId && data.clientInstanceId === this.clientInstanceId) return;
        void this.handleIncomingReadReceipt(String(data.roomId), data.reader as ChatReadReceipt);
      });

      // Broadcast Event 4: Room Created / Updated / Deleted
      ch.on('broadcast', { event: 'chat:room_updated' }, (payload: any) => {
        const data = payload?.payload;
        if (!data) return;
        if (data.clientInstanceId && data.clientInstanceId === this.clientInstanceId) return;
        if (data.deletedRoomId) {
          void this.handleIncomingRoomDeleted(String(data.deletedRoomId), data.deletedAt);
        } else if (data.room) {
          void this.handleIncomingRoomUpsert(data.room as ChatRoom);
        }
      });

      // Postgres Changes Event 5: Filtered ONLY to chat rooms index & deletion tombstones
      // (blocks 105KB recount_audit_results, 62KB produksi_qty_nota_map, 57KB putaway & other rooms' message blobs from Realtime fanout!)
      ch.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wms_system_docs', filter: `section_id=eq.${ROOMS_INDEX_DOC_KEY}` },
        (payload: any) => {
          const newUpdatedAt = String(payload?.new?.updated_at || '');
          if (newUpdatedAt && newUpdatedAt === this.lastServerRoomsUpdatedAt) return;
          const rawContent = payload?.new?.content;
          if (rawContent !== undefined && rawContent !== null) {
            let parsedRooms: ChatRoom[] | null = null;
            if (Array.isArray(rawContent)) {
              parsedRooms = rawContent as ChatRoom[];
            } else if (typeof rawContent === 'string') {
              try {
                const p = JSON.parse(rawContent);
                if (Array.isArray(p)) parsedRooms = p as ChatRoom[];
              } catch {}
            }
            if (Array.isArray(parsedRooms)) {
              if (newUpdatedAt) this.lastServerRoomsUpdatedAt = newUpdatedAt;
              void this.applyAuthoritativeRoomsSnapshot(parsedRooms, null, true);
              return;
            }
          }
          void this.syncRoomsFromServer(true);
        }
      );

      ch.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wms_system_docs', filter: `section_id=eq.${ROOMS_TOMBSTONE_DOC_KEY}` },
        (payload: any) => {
          const newUpdatedAt = String(payload?.new?.updated_at || '');
          if (newUpdatedAt && newUpdatedAt === this.lastServerTombstonesUpdatedAt) return;
          if (newUpdatedAt) this.lastServerTombstonesUpdatedAt = newUpdatedAt;
          void this.syncRoomsFromServer(true);
        }
      );

      ch.subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          this.trackPresence(activePage);
        }
      });

      this.channel = ch;
    } catch (err) {
      console.warn('[LiveChat] Realtime channel setup warning:', err);
    }
  }

  public trackPresence(activePage?: string, typingRoomId: string | null = null) {
    if (!this.channel || !this.currentSession) return;
    if (typingRoomId === null && !activePage && Date.now() - this.lastPresenceTrackAt < 90_000) {
      return;
    }
    const username = String(this.currentSession.username || '').trim().toLowerCase();
    if (!username) return;

    const displayName =
      this.currentSession.name ||
      getUserPersonName(username) ||
      this.currentSession.store_name ||
      username;

    try {
      this.lastPresenceTrackAt = Date.now();
      void this.channel.track({
        username,
        name: displayName,
        role: this.currentSession.role || 'Operator',
        store_name: this.currentSession.store_name || undefined,
        online_at: new Date().toISOString(),
        active_page: activePage || undefined,
        typing_room_id: typingRoomId,
      });
    } catch {}
  }

  public sendTypingIndicator(roomId: string | null) {
    this.trackPresence(undefined, roomId);
    if (this.typingTimeout) {
      clearTimeout(this.typingTimeout);
      this.typingTimeout = null;
    }
    if (roomId) {
      this.typingTimeout = setTimeout(() => {
        this.trackPresence(undefined, null);
      }, 3000);
    }
  }

  /**
   * Loads all registered WMS users so any existing or newly added user is immediately available
   */
  public async refreshUsersDirectory(force = false): Promise<ChatParticipantProfile[]> {
    if (!force && this.state.allUsersDirectory.length > 0 && Date.now() - this.directoryLoadedAt < 60_000) {
      return this.state.allUsersDirectory;
    }

    try {
      const users = await fetchWmsUsersFromSupabase();
      const map = new Map<string, ChatParticipantProfile>();

      for (const u of users || []) {
        const uname = String(u.username || '').trim().toLowerCase();
        if (!uname) continue;
        const rawName = String(u.name || '').trim();
        const resolvedName =
          rawName && rawName.toLowerCase() !== uname
            ? rawName
            : getUserPersonName(uname) || rawName || u.store_name || uname;
        map.set(uname, {
          username: uname,
          name: resolvedName,
          role: u.role || 'Operator',
          store_name: u.store_name || undefined,
        });
      }

      // Ensure current session user is also in directory
      if (this.currentSession?.username) {
        const myUname = this.currentSession.username.trim().toLowerCase();
        if (!map.has(myUname)) {
          map.set(myUname, {
            username: myUname,
            name:
              this.currentSession.name ||
              getUserPersonName(myUname) ||
              this.currentSession.store_name ||
              myUname,
            role: this.currentSession.role || 'Operator',
            store_name: this.currentSession.store_name || undefined,
          });
        }
      }

      // Also merge any online users
      for (const online of Object.values(this.state.onlineUsers)) {
        const uname = online.username.toLowerCase();
        if (!map.has(uname)) {
          map.set(uname, {
            username: uname,
            name: online.name,
            role: online.role,
            store_name: online.store_name,
          });
        }
      }

      const sorted = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
      this.state.allUsersDirectory = sorted;
      this.directoryLoadedAt = Date.now();
      this.notify();
      return sorted;
    } catch {
      return this.state.allUsersDirectory;
    }
  }

  /**
   * Ultra-low-egress background sync: checks ~180-byte updated_at watermark first.
   * Only downloads the 29 KB rooms index if updated_at actually changed (or pending offline flush exists).
   */
  public async syncRoomsIfChanged(triggerNotification = false, force = false): Promise<ChatRoom[]> {
    if (!this.currentSession?.username) return [];
    if (this.pendingUpsertRooms.size > 0 || !this.lastServerRoomsUpdatedAt) {
      return this.syncRoomsFromServer(triggerNotification);
    }
    const now = Date.now();
    if (!force && now - this.lastWatermarkSyncAt < 45_000) {
      return this.state.rooms;
    }
    this.lastWatermarkSyncAt = now;
    try {
      const rows = await supabaseFetch<Array<{ section_id?: string; updated_at?: string }>>(
        'wms_system_docs',
        'GET',
        null,
        `select=section_id,updated_at&section_id=in.(${ROOMS_INDEX_DOC_KEY},${ROOMS_TOMBSTONE_DOC_KEY})`
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const idxRow = rows.find((r) => r.section_id === ROOMS_INDEX_DOC_KEY);
        const tombRow = rows.find((r) => r.section_id === ROOMS_TOMBSTONE_DOC_KEY);
        const idxChanged = Boolean(idxRow?.updated_at && idxRow.updated_at !== this.lastServerRoomsUpdatedAt);
        const tombChanged = Boolean(tombRow?.updated_at && tombRow.updated_at !== this.lastServerTombstonesUpdatedAt);
        if (!idxChanged && !tombChanged) {
          return this.state.rooms;
        }
      }
    } catch {
      return this.state.rooms;
    }
    return this.syncRoomsFromServer(triggerNotification);
  }

  /**
   * Syncs the authoritative rooms index and deletion tombstones from wms_system_docs.
   * Ensures any room deleted on Laptop is immediately removed from HP's state & IndexedDB.
   */
  public async syncRoomsFromServer(triggerNotification = false): Promise<ChatRoom[]> {
    if (!this.currentSession?.username) return [];
    if (this.roomsSyncInFlight) return this.roomsSyncInFlight;

    this.roomsSyncInFlight = (async () => {
      this.state.isLoadingRooms = true;
      this.notify();

      try {
        // Retry flushing any pending rooms that previously failed to save while offline
        if (this.pendingUpsertRooms.size > 0) {
          const pendingBatch = Array.from(this.pendingUpsertRooms.values());
          const flushed = await this.mutateRoomsIndexOnServer({
            mode: 'upsert',
            upsertRooms: pendingBatch,
          });
          if (flushed) {
            for (const pr of pendingBatch) {
              this.pendingUpsertRooms.delete(pr.id);
            }
          }
        }

        const [indexRes, tombRes] = await Promise.all([
          fetchSystemDocJsonDetailed<ChatRoom[]>(ROOMS_INDEX_DOC_KEY),
          fetchSystemDocJsonDetailed<Record<string, string>>(ROOMS_TOMBSTONE_DOC_KEY),
        ]);

        if (indexRes.updatedAt) this.lastServerRoomsUpdatedAt = indexRes.updatedAt;
        if (tombRes.updatedAt) this.lastServerTombstonesUpdatedAt = tombRes.updatedAt;

        const serverRooms = indexRes.ok && Array.isArray(indexRes.data) ? indexRes.data : null;
        const serverTombstones = tombRes.ok && tombRes.data && typeof tombRes.data === 'object' ? tombRes.data : null;

        return await this.applyAuthoritativeRoomsSnapshot(serverRooms, serverTombstones, triggerNotification);
      } catch (err) {
        console.warn('[LiveChat] syncRoomsFromServer warning:', err);
        return this.state.rooms;
      } finally {
        this.state.isLoadingRooms = false;
        this.notify();
      }
    })();

    try {
      return await this.roomsSyncInFlight;
    } finally {
      this.roomsSyncInFlight = null;
    }
  }

  private async applyAuthoritativeRoomsSnapshot(
    serverRooms: ChatRoom[] | null,
    serverTombstones: Record<string, string> | null,
    triggerNotification = false
  ): Promise<ChatRoom[]> {
    if (!this.currentSession?.username) return [];
    const me = this.currentSession.username.trim().toLowerCase();
    try {
      if (serverTombstones) {
        for (const [rid, ts] of Object.entries(serverTombstones)) {
          if (!rid || typeof ts !== 'string') continue;
          const prevTs = this.deletedRoomTombstones[rid];
          if (!prevTs || new Date(ts).getTime() > new Date(prevTs).getTime()) {
            this.deletedRoomTombstones[rid] = ts;
          }
        }
        saveLocalDeletedTombstones(this.deletedRoomTombstones);
      }

      const roomMap = new Map<string, ChatRoom>();

      if (Array.isArray(serverRooms)) {
        // Server index is authoritative! Only include rooms present on the server (that aren't deleted by a newer tombstone)
        for (const r of serverRooms) {
          if (r?.id && !isRoomDeletedByTombstone(r, this.deletedRoomTombstones)) {
            if (this.deletedRoomTombstones[r.id]) {
              delete this.deletedRoomTombstones[r.id];
              saveLocalDeletedTombstones(this.deletedRoomTombstones);
            }
            roomMap.set(r.id, r);
          }
        }
        // Plus any room currently in the middle of an optimistic upsert (or pending offline flush) on this device
        for (const [id, pendingRoom] of this.pendingUpsertRooms.entries()) {
          if (!isRoomDeletedByTombstone(pendingRoom, this.deletedRoomTombstones)) {
            roomMap.set(id, pendingRoom);
          }
        }
        // Plus any room created/upserted within the last 20 seconds so overlapping background polls never purge a newly opened chat
        const nowMs = Date.now();
        for (const [id, entry] of this.recentlyUpsertedRooms.entries()) {
          if (nowMs > entry.expiresAt) {
            this.recentlyUpsertedRooms.delete(id);
            continue;
          }
          if (!roomMap.has(id) && !isRoomDeletedByTombstone(entry.room, this.deletedRoomTombstones)) {
            roomMap.set(id, entry.room);
          }
        }
      } else {
        // Offline / fallback only when server doc could not be fetched
        for (const r of this.state.rooms) {
          if (r?.id && !isRoomDeletedByTombstone(r, this.deletedRoomTombstones)) {
            roomMap.set(r.id, r);
          }
        }
      }

      const allAuthoritative = Array.from(roomMap.values());
      const hasUnexpectedEmptyServer =
        Array.isArray(serverRooms) &&
        serverRooms.length === 0 &&
        this.state.rooms.some((r) => r?.id && !isRoomDeletedByTombstone(r, this.deletedRoomTombstones));

      if (Array.isArray(serverRooms) && !hasUnexpectedEmptyServer) {
        // Purge any rooms from local IndexedDB & memory that were deleted on another device
        const purgedRoomIds = await idbReconcileAuthoritativeRooms(
          allAuthoritative,
          this.deletedRoomTombstones
        );
        for (const purgedId of purgedRoomIds) {
          delete this.state.messagesByRoom[purgedId];
        }
        // Also clean any in-memory rooms that are no longer in roomMap
        for (const prevRoom of this.state.rooms) {
          if (prevRoom?.id && !roomMap.has(prevRoom.id)) {
            delete this.state.messagesByRoom[prevRoom.id];
            await idbDeleteRoom(prevRoom.id);
          }
        }
      } else {
        await idbSaveRooms(allAuthoritative);
      }

      const myRooms = allAuthoritative
        .filter((r) => this.isUserInRoom(r, me))
        .sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));

      // If the currently active room was deleted on another device (or user was removed), close it cleanly
      if (this.state.activeRoomId && !myRooms.some((r) => r.id === this.state.activeRoomId)) {
        delete this.state.messagesByRoom[this.state.activeRoomId];
        this.state.activeRoomId = null;
      }

      const isOnLiveChatPage =
        typeof window !== 'undefined' && window.location.pathname.includes('live-chat');

      for (const r of myRooms) {
        const lastMsgId = String(r.last_message_id || '').trim();
        if (!lastMsgId) continue;
        const lastSender = String(r.last_message_sender || '').trim().toLowerCase();
        const isUnread =
          Array.isArray(r.unread_by) && r.unread_by.some((u) => String(u || '').toLowerCase() === me);

        if (!this.hasSeededUnread && !triggerNotification) {
          const msgTs = r.last_message_at ? new Date(r.last_message_at).getTime() : 0;
          const isRecentMissed =
            isUnread &&
            lastSender !== me &&
            msgTs > 0 &&
            Date.now() - msgTs <= 10 * 60 * 1000 &&
            !this.notifiedMessageIds.has(lastMsgId);

          if (!isRecentMissed) {
            this.notifiedMessageIds.add(lastMsgId);
            continue;
          }
        }

        if (isUnread && lastSender !== me && !this.notifiedMessageIds.has(lastMsgId)) {
          this.notifiedMessageIds.add(lastMsgId);
          savePersistedNotifiedOrderIds(this.notifiedMessageIds);
          void syncNotifiedOrdersToServiceWorker(Array.from(this.notifiedMessageIds));

          const allowNotify = shouldNotifyUserForStoreOpsMessage(
            r,
            lastSender,
            me,
            this.currentSession
          );

          const isViewingThisRoom =
            this.state.activeRoomId === r.id && (this.state.isFloatingOpen || isOnLiveChatPage);

          if (!isViewingThisRoom && allowNotify) {
            const senderLabel = String(
              r.last_message_sender_name || r.last_message_sender || 'Rekan Tim'
            ).trim();
            const synthMessage: ChatMessage = {
              id: lastMsgId,
              room_id: r.id,
              sender_username: lastSender,
              sender_name: senderLabel,
              sender_role: 'Operator',
              text: r.last_message_text || 'Mengirim pesan baru',
              created_at: r.last_message_at || new Date().toISOString(),
              read_by: [],
            };

            playNewTaskChime();
            vibrateDevice([200, 100, 200]);
            this.state.incomingToastMessage = { message: synthMessage, room: r };
            this.incomingListeners.forEach((fn) => {
              try {
                fn(r, synthMessage);
              } catch {}
            });

            const textLower = (r.last_message_text || '').toLowerCase();
            const isMentioned =
              textLower.includes(`@${me}`) || textLower.includes('@semua') || textLower.includes('@all');
            const notifTitle = isMentioned
              ? `🔔 [${r.name || 'Grup'}] ${senderLabel} menandai Anda!`
              : r.type === 'group'
              ? `💬 [${r.name || 'Grup Diskusi'}] ${senderLabel}`
              : `💬 Pesan dari ${senderLabel}`;
            void showPushNotification(notifTitle, {
              body: r.last_message_text || '📷 Mengirim lampiran foto',
              tag: `wms-chat-${r.id}`,
              url: '/live-chat',
              page: 'live_chat',
              roomId: r.id,
              roomName: r.name || senderLabel,
              actions: [
                {
                  action: 'chat_reply',
                  type: 'text',
                  title: '💬 Balas Cepat',
                  placeholder: 'Ketik balasan pesan...',
                },
                {
                  action: 'chat_mark_read',
                  title: '✓✓ Tandai Dibaca',
                },
              ],
            });
          }
        }
      }

      const prevActiveRoom = this.state.activeRoomId
        ? this.state.rooms.find((r) => r.id === this.state.activeRoomId)
        : undefined;
      const nextActiveRoom = this.state.activeRoomId
        ? myRooms.find((r) => r.id === this.state.activeRoomId)
        : undefined;

      this.state.rooms = myRooms;
      this.state.isLoadingRooms = false;
      this.notify();

      // Delta-sync active room messages only on explicit refresh OR when active room metadata actually changed
      if (this.state.activeRoomId && nextActiveRoom) {
        const activeMetaChanged =
          !triggerNotification ||
          !prevActiveRoom ||
          prevActiveRoom.last_message_id !== nextActiveRoom.last_message_id ||
          prevActiveRoom.updated_at !== nextActiveRoom.updated_at ||
          prevActiveRoom.last_message_text !== nextActiveRoom.last_message_text;
        if (activeMetaChanged) {
          void this.syncRoomMessagesFromServer(this.state.activeRoomId);
        }
      }

      return myRooms;
    } catch {
      this.state.isLoadingRooms = false;
      this.notify();
      return this.state.rooms;
    }
  }

  /**
   * Syncs messages for a specific room from Supabase and reconciles deletions/edits with local IndexedDB
   */
  public async syncRoomMessagesFromServer(roomId: string): Promise<void> {
    if (!roomId) return;
    const room = this.state.rooms.find((r) => r.id === roomId);
    if (room && isRoomDeletedByTombstone(room, this.deletedRoomTombstones)) {
      await this.handleIncomingRoomDeleted(roomId, this.deletedRoomTombstones[roomId]);
      return;
    }

    try {
      const [localMsgs, hotMsgs] = await Promise.all([
        idbGetRoomMessages(roomId),
        fetchSystemDocJson<ChatMessage[]>(`${ROOM_MSGS_DOC_PREFIX}${roomId}`),
      ]);

      const minValidMs = this.getMinValidMessageTimeMs(roomId, room);

      if (Array.isArray(hotMsgs)) {
        const hasColdArchives = Boolean(room && Array.isArray(room.archive_urls) && room.archive_urls.length > 0);
        const nowMs = Date.now();
        const hasVeryRecentLocal = localMsgs.some((m) => {
          const ms = new Date(m.created_at).getTime();
          return Number.isFinite(ms) && nowMs - ms < 20_000;
        });
        // If server hot store is empty and there are no cold archives or in-flight local messages, clear messages
        if (hotMsgs.length === 0 && !hasColdArchives && !hasVeryRecentLocal) {
          this.state.messagesByRoom[roomId] = [];
          await idbSaveRoomMessages(roomId, []);
        } else {
          const merged = mergeMessagesIdempotent(localMsgs, hotMsgs, minValidMs);
          this.state.messagesByRoom[roomId] = merged;
          await idbSaveRoomMessages(roomId, merged);
        }
        this.notify();
      }
    } catch {}
  }

  /**
   * Opens a room, loads permanent local IndexedDB messages immediately, and delta-syncs hot messages from Supabase
   */
  public async selectRoom(roomId: string | null): Promise<void> {
    if (!roomId) {
      this.state.activeRoomId = null;
      this.notify();
      return;
    }

    const room = this.state.rooms.find((r) => r.id === roomId);
    if (room && isRoomDeletedByTombstone(room, this.deletedRoomTombstones)) {
      await this.handleIncomingRoomDeleted(roomId, this.deletedRoomTombstones[roomId]);
      return;
    }

    this.state.activeRoomId = roomId;
    const minValidMs = this.getMinValidMessageTimeMs(roomId, room);

    // 1. Load permanent local messages from IndexedDB (0 ms, 0 egress)
    const rawLocalMsgs = await idbGetRoomMessages(roomId);
    const localMsgs =
      minValidMs > 0
        ? rawLocalMsgs.filter((m) => {
            const ms = new Date(m.created_at).getTime();
            return Number.isFinite(ms) && ms > minValidMs;
          })
        : rawLocalMsgs;

    if (localMsgs.length > 0) {
      this.state.messagesByRoom[roomId] = localMsgs;
      this.notify();
    } else {
      this.state.isLoadingMessages = true;
      this.notify();
    }

    // 2. Fetch hot messages for this room from wms_system_docs and merge idempotently
    try {
      const hotMsgs = await fetchSystemDocJson<ChatMessage[]>(`${ROOM_MSGS_DOC_PREFIX}${roomId}`);
      if (Array.isArray(hotMsgs)) {
        const hasColdArchives = Boolean(room && Array.isArray(room.archive_urls) && room.archive_urls.length > 0);
        const nowMs = Date.now();
        const hasVeryRecentLocal = localMsgs.some((m) => {
          const ms = new Date(m.created_at).getTime();
          return Number.isFinite(ms) && nowMs - ms < 20_000;
        });
        if (hotMsgs.length === 0 && !hasColdArchives && !hasVeryRecentLocal) {
          this.state.messagesByRoom[roomId] = [];
          await idbSaveRoomMessages(roomId, []);
        } else {
          const merged = mergeMessagesIdempotent(localMsgs, hotMsgs, minValidMs);
          this.state.messagesByRoom[roomId] = merged;
          await idbSaveRoomMessages(roomId, merged);
        }
      } else if (!this.state.messagesByRoom[roomId]) {
        this.state.messagesByRoom[roomId] = [];
      }
    } catch {}

    this.state.isLoadingMessages = false;
    this.notify();

    // 3. Mark room messages as read (✓✓)
    await this.markRoomAsRead(roomId);
  }

  /**
   * Load older archived messages from Google Drive cold storage if user is on a new device
   */
  public async loadArchivedMessagesFromGdrive(roomId: string): Promise<number> {
    const room = this.state.rooms.find((r) => r.id === roomId);
    if (!room || !Array.isArray(room.archive_urls) || room.archive_urls.length === 0) {
      return 0;
    }

    const minValidMs = this.getMinValidMessageTimeMs(roomId, room);
    let addedCount = 0;
    const currentMsgs = this.state.messagesByRoom[roomId] || (await idbGetRoomMessages(roomId));
    let merged = [...currentMsgs];

    for (const url of room.archive_urls) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          const archivedBatch = await res.json();
          if (Array.isArray(archivedBatch)) {
            const beforeLen = merged.length;
            merged = mergeMessagesIdempotent(merged, archivedBatch, minValidMs);
            addedCount += Math.max(0, merged.length - beforeLen);
          }
        }
      } catch {}
    }

    if (addedCount > 0) {
      this.state.messagesByRoom[roomId] = merged;
      await idbSaveRoomMessages(roomId, merged);
      this.notify();
    }
    return addedCount;
  }

  /**
   * Get or create a 1-on-1 Direct Message room with another user
   */
  public async openOrCreateDirectRoom(targetUser: ChatParticipantProfile): Promise<ChatRoom | null> {
    if (!this.currentSession?.username) return null;
    const me = this.currentSession.username.trim().toLowerCase();
    const other = targetUser.username.trim().toLowerCase();
    if (!me || !other || me === other) return null;

    const sortedPair = [me, other].sort();
    const directRoomId = `direct_${sortedPair[0]}_${sortedPair[1]}`;

    const existing = this.state.rooms.find(
      (r) => r.id === directRoomId && !isRoomDeletedByTombstone(r, this.deletedRoomTombstones)
    );
    if (existing) {
      this.state.activeRoomId = existing.id;
      this.notify();
      await this.selectRoom(existing.id);
      return existing;
    }

    const myName =
      this.currentSession.name ||
      getUserPersonName(me) ||
      this.currentSession.store_name ||
      me;

    const prevDeletedIso = this.deletedRoomTombstones[directRoomId];
    const prevDeletedMs = prevDeletedIso ? new Date(prevDeletedIso).getTime() : 0;
    const safeNowMs = Math.max(Date.now(), Number.isFinite(prevDeletedMs) ? prevDeletedMs + 2000 : 0);
    const now = new Date(safeNowMs).toISOString();

    if (this.deletedRoomTombstones[directRoomId]) {
      delete this.deletedRoomTombstones[directRoomId];
      saveLocalDeletedTombstones(this.deletedRoomTombstones);
    }

    const otherDisplayName =
      targetUser.name && targetUser.name.trim().toLowerCase() !== other
        ? targetUser.name.trim()
        : getUserPersonName(other) || targetUser.name || other;

    const newRoom: ChatRoom = {
      id: directRoomId,
      type: 'direct',
      name: otherDisplayName,
      participants: sortedPair,
      participant_profiles: {
        [me]: {
          username: me,
          name: myName,
          role: this.currentSession.role || 'Operator',
          store_name: this.currentSession.store_name || undefined,
        },
        [other]: {
          username: other,
          name: otherDisplayName,
          role: targetUser.role || 'Operator',
          store_name: targetUser.store_name || undefined,
        },
      },
      created_by: me,
      created_by_name: myName,
      created_at: now,
      updated_at: now,
      unread_by: [],
      unread_counts: {},
    };

    // Optimistically activate room in 0ms so UI switches to the chat conversation immediately
    this.pendingUpsertRooms.set(directRoomId, newRoom);
    this.recentlyUpsertedRooms.set(directRoomId, {
      room: newRoom,
      expiresAt: Date.now() + 20_000,
    });
    this.state.messagesByRoom[directRoomId] = [];
    const existingIdx = this.state.rooms.findIndex((r) => r.id === directRoomId);
    if (existingIdx >= 0) {
      this.state.rooms[existingIdx] = newRoom;
    } else {
      this.state.rooms.unshift(newRoom);
    }
    this.state.rooms.sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));
    this.state.activeRoomId = newRoom.id;
    this.notify();

    // Ensure any stale local messages from a previously deleted conversation with this ID are wiped first
    await idbDeleteRoom(directRoomId);
    await this.upsertRoomToServer(newRoom);
    await this.selectRoom(newRoom.id);
    return newRoom;
  }

  /**
   * Create a Multi-User Group Discussion Room (Restricted to Admin & Superadmin)
   */
  public async createGroupRoom(params: {
    name: string;
    topic?: string;
    theme_color?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'purple';
    participantUsernames: string[];
  }): Promise<{ success: boolean; room?: ChatRoom; error?: string }> {
    if (!this.currentSession) {
      return { success: false, error: 'Silakan login terlebih dahulu.' };
    }

    const canManage =
      isSuperadmin(this.currentSession) ||
      Boolean(this.currentSession.permissions?.action_manage_chat_groups);

    if (!canManage) {
      return {
        success: false,
        error: 'Hanya Admin dan Superadmin yang dapat membuat Ruang Diskusi Grup baru.',
      };
    }

    const cleanName = String(params.name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'Nama Ruang Diskusi wajib diisi.' };
    }

    const me = this.currentSession.username.trim().toLowerCase();
    const myName =
      this.currentSession.name ||
      getUserPersonName(me) ||
      this.currentSession.store_name ||
      me;

    const uniqueMembers = Array.from(
      new Set([me, ...params.participantUsernames.map((u) => u.trim().toLowerCase()).filter(Boolean)])
    );

    if (uniqueMembers.length < 2) {
      return { success: false, error: 'Pilih minimal 1 rekan lain untuk dimasukkan ke Ruang Diskusi.' };
    }

    const profiles: Record<string, ChatParticipantProfile> = {};
    for (const uname of uniqueMembers) {
      const found = this.state.allUsersDirectory.find((u) => u.username.toLowerCase() === uname);
      profiles[uname] = found || {
        username: uname,
        name: uname === me ? myName : getUserPersonName(uname) || uname,
        role: uname === me ? this.currentSession.role || 'Superadmin' : 'Operator',
      };
    }

    const now = new Date().toISOString();
    const roomId = `group_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const newRoom: ChatRoom = {
      id: roomId,
      type: 'group',
      name: cleanName,
      topic: params.topic?.trim() || undefined,
      theme_color: params.theme_color || 'indigo',
      participants: uniqueMembers,
      participant_profiles: profiles,
      created_by: me,
      created_by_name: myName,
      created_at: now,
      updated_at: now,
      last_message_text: `Ruang diskusi "${cleanName}" dibuat oleh ${myName}`,
      last_message_sender: me,
      last_message_sender_name: myName,
      last_message_at: now,
      unread_by: uniqueMembers.filter((u) => u !== me),
      unread_counts: uniqueMembers.reduce((acc, u) => {
        acc[u] = u === me ? 0 : 1;
        return acc;
      }, {} as Record<string, number>),
    };

    await this.upsertRoomToServer(newRoom);
    await this.selectRoom(newRoom.id);
    return { success: true, room: newRoom };
  }

  /**
   * Resolves a Store's canonical code, official name, and WMS user account profile
   * without touching CS accounts (chococs*) or Gudang/Marketplace placeholders.
   */
  public async resolveStoreAccountForGroup(
    storeNameOrCode?: string,
    explicitCode?: string
  ): Promise<{
    canonicalCodeLower: string;
    fullStoreName: string;
    storeProfile: ChatParticipantProfile;
  } | null> {
    const rawInput = String(storeNameOrCode || '').trim();
    const rawLower = rawInput.toLowerCase();
    if (
      !rawInput ||
      rawLower === 'marketplace' ||
      rawLower === 'gudang' ||
      rawLower === 'warehouse' ||
      rawLower.includes('gudang utama')
    ) {
      return null;
    }

    if (this.state.allUsersDirectory.length === 0) {
      await this.refreshUsersDirectory();
    }

    const fullStoreName = getFullStoreName(rawInput) || rawInput;
    const fullLower = fullStoreName.trim().toLowerCase();
    let derivedCode = String(explicitCode || getStoreCode(fullStoreName) || getStoreCode(rawInput) || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    if (derivedCode === 'lvl') {
      derivedCode = 'lvt';
    }
    if (!derivedCode || derivedCode === 'store') {
      derivedCode = fullLower.replace(/[^a-z0-9]/g, '').slice(0, 6);
    }
    if (!derivedCode) return null;

    const aliasUsername = STORE_ACCOUNT_USERNAME_ALIASES[derivedCode];
    const expectedUsername = aliasUsername || (derivedCode.startsWith('choco') ? derivedCode : `choco${derivedCode}`);

    const matchedUser = this.state.allUsersDirectory.find((u) => {
      const uname = String(u.username || '').trim().toLowerCase();
      if (!uname) return false;
      if (uname === 'warehouse' || uname === 'chocoadm' || uname.startsWith('chococs')) return false;
      const roleLower = String(u.role || '').trim().toLowerCase();
      if (roleLower === 'customer service') return false;
      if (uname === expectedUsername) return true;
      if (aliasUsername && uname === `choco${derivedCode}`) return true;
      if (u.store_name && getFullStoreName(u.store_name).toLowerCase() === fullLower) return true;
      if (u.name && getFullStoreName(u.name).toLowerCase() === fullLower && roleLower === 'store') return true;
      return false;
    });

    const resolvedUsername = matchedUser?.username?.trim().toLowerCase() || expectedUsername;
    const storeProfile: ChatParticipantProfile = matchedUser || {
      username: resolvedUsername,
      name: fullStoreName,
      role: 'Store',
      store_name: fullStoreName,
    };

    return {
      canonicalCodeLower: derivedCode,
      fullStoreName,
      storeProfile,
    };
  }

  /**
   * Lazily creates or heals a permanent deterministic Store Ops group:
   * roomId = group_ops_<storeCodeLower>
   * STRICT members ONLY: @warehouse, @chocoadm, and the 1 related Store account.
   */
  public async ensureStoreOpsGroupRoom(params: {
    storeName: string;
    storeCode?: string;
    targetStoreUsername?: string;
  }): Promise<ChatRoom | null> {
    const resolved = await this.resolveStoreAccountForGroup(params.storeName, params.storeCode);
    if (!resolved) return null;

    const { canonicalCodeLower, fullStoreName, storeProfile } = resolved;
    const storeUsername = String(params.targetStoreUsername || storeProfile.username || '')
      .trim()
      .toLowerCase();
    if (!storeUsername) return null;

    const roomId = `group_ops_${canonicalCodeLower}`;
    const targetParticipants = Array.from(
      new Set<string>([...WAREHOUSE_OPS_CORE_ACCOUNTS, storeUsername])
    );

    const buildProfile = (uname: string): ChatParticipantProfile => {
      if (uname === storeUsername) {
        return { ...storeProfile, username: storeUsername, store_name: storeProfile.store_name || fullStoreName };
      }
      const dirMatch = this.state.allUsersDirectory.find((u) => u.username.toLowerCase() === uname);
      if (dirMatch) return dirMatch;
      return {
        username: uname,
        name: getUserPersonName(uname) || (uname === 'chocoadm' ? 'Admin Warehouse' : 'Warehouse'),
        role: 'Superadmin',
      };
    };

    // Check local state first, then authoritative server index (crucial for cross-store notifications)
    let existing = this.state.rooms.find(
      (r) => r.id === roomId && !isRoomDeletedByTombstone(r, this.deletedRoomTombstones)
    );

    if (!existing) {
      const [serverRooms, serverTombstones] = await Promise.all([
        fetchSystemDocJson<ChatRoom[]>(ROOMS_INDEX_DOC_KEY),
        fetchSystemDocJson<Record<string, string>>(ROOMS_TOMBSTONE_DOC_KEY),
      ]);
      if (serverTombstones && typeof serverTombstones === 'object') {
        Object.assign(this.deletedRoomTombstones, serverTombstones);
        saveLocalDeletedTombstones(this.deletedRoomTombstones);
      }
      if (Array.isArray(serverRooms)) {
        const srvMatch = serverRooms.find((r) => r?.id === roomId);
        if (srvMatch && !isRoomDeletedByTombstone(srvMatch, this.deletedRoomTombstones)) {
          existing = srvMatch;
        }
      }
    }

    if (existing) {
      const currentParticipants = (existing.participants || []).map((p) => p.toLowerCase());
      const participantsExactMatch =
        currentParticipants.length === targetParticipants.length &&
        targetParticipants.every((p) => currentParticipants.includes(p));
      const metadataMatch =
        existing.system_group_kind === 'store_ops' &&
        existing.store_code === canonicalCodeLower.toUpperCase() &&
        existing.store_name === fullStoreName;

      if (participantsExactMatch && metadataMatch) {
        return existing;
      }

      const nextProfiles: Record<string, ChatParticipantProfile> = {};
      for (const p of targetParticipants) {
        nextProfiles[p] = existing.participant_profiles?.[p] || buildProfile(p);
      }

      const reconciledRoom: ChatRoom = {
        ...existing,
        name: `[MS & Alter] ${fullStoreName}`,
        topic: `Koordinasi Manual Shipment & Alteration (${fullStoreName})`,
        theme_color: existing.theme_color || 'indigo',
        participants: targetParticipants,
        participant_profiles: nextProfiles,
        system_group_kind: 'store_ops',
        store_code: canonicalCodeLower.toUpperCase(),
        store_name: fullStoreName,
        updated_at: new Date().toISOString(),
      };
      await this.upsertRoomToServer(reconciledRoom);
      return reconciledRoom;
    }

    // Revive safely if a previous tombstone existed
    const prevDeletedIso = this.deletedRoomTombstones[roomId];
    const prevDeletedMs = prevDeletedIso ? new Date(prevDeletedIso).getTime() : 0;
    const safeNowMs = Math.max(Date.now(), Number.isFinite(prevDeletedMs) ? prevDeletedMs + 2000 : 0);
    const nowIso = new Date(safeNowMs).toISOString();

    if (this.deletedRoomTombstones[roomId]) {
      delete this.deletedRoomTombstones[roomId];
      saveLocalDeletedTombstones(this.deletedRoomTombstones);
    }

    const profiles: Record<string, ChatParticipantProfile> = {};
    for (const p of targetParticipants) {
      profiles[p] = buildProfile(p);
    }

    const newRoom: ChatRoom = {
      id: roomId,
      type: 'group',
      name: `[MS & Alter] ${fullStoreName}`,
      topic: `Koordinasi Manual Shipment & Alteration (${fullStoreName})`,
      theme_color: 'indigo',
      participants: targetParticipants,
      participant_profiles: profiles,
      created_by: 'warehouse',
      created_by_name: 'WMS System',
      created_at: nowIso,
      updated_at: nowIso,
      unread_by: [],
      unread_counts: {},
      system_group_kind: 'store_ops',
      store_code: canonicalCodeLower.toUpperCase(),
      store_name: fullStoreName,
    };

    await this.upsertRoomToServer(newRoom);
    return newRoom;
  }

  /**
   * Checks whether a specific Order ID has already been logged in a room's messages
   * (checks local memory, IndexedDB, and authoritative Supabase hot store to prevent duplicates).
   */
  public async hasOrderMessageInRoom(
    roomId: string,
    orderId: string
  ): Promise<{ ok: boolean; found: boolean }> {
    const cleanRoomId = String(roomId || '').trim();
    const cleanOrderId = String(orderId || '').trim().toUpperCase();
    if (!cleanRoomId || !cleanOrderId || cleanOrderId === '-') {
      return { ok: true, found: false };
    }

    const matchesOrder = (msgs: ChatMessage[]): boolean =>
      msgs.some((m) => {
        if (!m || m.is_deleted) return false;
        if (String(m.order_context?.order_id || '').trim().toUpperCase() === cleanOrderId) {
          return true;
        }
        if (
          Array.isArray(m.context_tags) &&
          m.context_tags.some(
            (t) => t?.type === 'ORDER' && String(t.code || '').trim().toUpperCase() === cleanOrderId
          )
        ) {
          return true;
        }
        const upperText = String(m.text || '').toUpperCase();
        return upperText.includes(`#${cleanOrderId}`);
      });

    const memMsgs = this.state.messagesByRoom[cleanRoomId];
    if (Array.isArray(memMsgs) && matchesOrder(memMsgs)) {
      return { ok: true, found: true };
    }

    const idbMsgs = await idbGetRoomMessages(cleanRoomId);
    if (Array.isArray(idbMsgs) && matchesOrder(idbMsgs)) {
      return { ok: true, found: true };
    }

    const srvRes = await fetchSystemDocJsonDetailed<ChatMessage[]>(`${ROOM_MSGS_DOC_PREFIX}${cleanRoomId}`);
    if (!srvRes.ok) {
      // Fail-safe: do not post potential duplicate if server read failed/timed out
      return { ok: false, found: false };
    }
    if (Array.isArray(srvRes.data) && matchesOrder(srvRes.data)) {
      return { ok: true, found: true };
    }

    return { ok: true, found: false };
  }

  /**
   * Batch-ensures permanent Store Ops ([MS & Alter]) group rooms in a single atomic CAS write.
   * Existing rooms with matching participants & metadata are left untouched.
   */
  public async ensureBatchStoreOpsGroupRooms(
    stores: Array<{ storeName: string; storeCode?: string }>
  ): Promise<ChatRoom[]> {
    if (!Array.isArray(stores) || stores.length === 0) return [];

    if (this.state.allUsersDirectory.length === 0) {
      await this.refreshUsersDirectory();
    }

    const [indexRes, tombRes] = await Promise.all([
      fetchSystemDocJsonDetailed<ChatRoom[]>(ROOMS_INDEX_DOC_KEY),
      fetchSystemDocJsonDetailed<Record<string, string>>(ROOMS_TOMBSTONE_DOC_KEY),
    ]);

    if (!indexRes.ok || !tombRes.ok) {
      return [];
    }

    if (tombRes.data && typeof tombRes.data === 'object') {
      Object.assign(this.deletedRoomTombstones, tombRes.data);
      saveLocalDeletedTombstones(this.deletedRoomTombstones);
    }

    const serverRooms = Array.isArray(indexRes.data) ? indexRes.data : [];
    const serverById = new Map<string, ChatRoom>();
    for (const r of serverRooms) {
      if (r?.id) serverById.set(r.id, r);
    }

    const buildProfile = (
      uname: string,
      storeUsername: string,
      storeProfile: ChatParticipantProfile,
      fullStoreName: string
    ): ChatParticipantProfile => {
      if (uname === storeUsername) {
        return { ...storeProfile, username: storeUsername, store_name: storeProfile.store_name || fullStoreName };
      }
      const dirMatch = this.state.allUsersDirectory.find((u) => u.username.toLowerCase() === uname);
      if (dirMatch) return dirMatch;
      return {
        username: uname,
        name: getUserPersonName(uname) || (uname === 'chocoadm' ? 'Admin Warehouse' : 'Warehouse'),
        role: 'Superadmin',
      };
    };

    const toUpsert: ChatRoom[] = [];
    const seenRoomIds = new Set<string>();
    let tombstonesDirty = false;

    for (const st of stores) {
      const resolved = await this.resolveStoreAccountForGroup(st.storeName, st.storeCode);
      if (!resolved) continue;

      const { canonicalCodeLower, fullStoreName, storeProfile } = resolved;
      const storeUsername = String(storeProfile.username || '').trim().toLowerCase();
      if (!storeUsername) continue;

      const roomId = `group_ops_${canonicalCodeLower}`;
      if (seenRoomIds.has(roomId)) continue;
      seenRoomIds.add(roomId);

      const targetParticipants = Array.from(
        new Set<string>([...WAREHOUSE_OPS_CORE_ACCOUNTS, storeUsername])
      );

      const existing = serverById.get(roomId);
      if (existing && !isRoomDeletedByTombstone(existing, this.deletedRoomTombstones)) {
        const currentParticipants = (existing.participants || []).map((p) => p.toLowerCase());
        const participantsExactMatch =
          currentParticipants.length === targetParticipants.length &&
          targetParticipants.every((p) => currentParticipants.includes(p));
        const metadataMatch =
          existing.system_group_kind === 'store_ops' &&
          existing.store_code === canonicalCodeLower.toUpperCase() &&
          existing.store_name === fullStoreName;

        if (participantsExactMatch && metadataMatch) {
          continue;
        }

        const nextProfiles: Record<string, ChatParticipantProfile> = {};
        for (const p of targetParticipants) {
          nextProfiles[p] =
            existing.participant_profiles?.[p] || buildProfile(p, storeUsername, storeProfile, fullStoreName);
        }

        toUpsert.push({
          ...existing,
          name: `[MS & Alter] ${fullStoreName}`,
          topic: `Koordinasi Manual Shipment & Alteration (${fullStoreName})`,
          theme_color: existing.theme_color || 'indigo',
          participants: targetParticipants,
          participant_profiles: nextProfiles,
          system_group_kind: 'store_ops',
          store_code: canonicalCodeLower.toUpperCase(),
          store_name: fullStoreName,
          updated_at: new Date().toISOString(),
        });
        continue;
      }

      const prevDeletedIso = this.deletedRoomTombstones[roomId];
      const prevDeletedMs = prevDeletedIso ? new Date(prevDeletedIso).getTime() : 0;
      const safeNowMs = Math.max(Date.now(), Number.isFinite(prevDeletedMs) ? prevDeletedMs + 2000 : 0);
      const nowIso = new Date(safeNowMs).toISOString();

      if (this.deletedRoomTombstones[roomId]) {
        delete this.deletedRoomTombstones[roomId];
        tombstonesDirty = true;
      }

      const profiles: Record<string, ChatParticipantProfile> = {};
      for (const p of targetParticipants) {
        profiles[p] = buildProfile(p, storeUsername, storeProfile, fullStoreName);
      }

      toUpsert.push({
        id: roomId,
        type: 'group',
        name: `[MS & Alter] ${fullStoreName}`,
        topic: `Koordinasi Manual Shipment & Alteration (${fullStoreName})`,
        theme_color: 'indigo',
        participants: targetParticipants,
        participant_profiles: profiles,
        created_by: 'warehouse',
        created_by_name: 'WMS System',
        created_at: nowIso,
        updated_at: nowIso,
        unread_by: [],
        unread_counts: {},
        system_group_kind: 'store_ops',
        store_code: canonicalCodeLower.toUpperCase(),
        store_name: fullStoreName,
      });
    }

    if (tombstonesDirty) {
      saveLocalDeletedTombstones(this.deletedRoomTombstones);
    }

    if (toUpsert.length === 0) {
      return [];
    }

    for (const r of toUpsert) {
      this.pendingUpsertRooms.set(r.id, r);
      this.recentlyUpsertedRooms.set(r.id, {
        room: r,
        expiresAt: Date.now() + 20_000,
      });
    }

    const myRoomsToSave: ChatRoom[] = [];
    for (const r of toUpsert) {
      if (this.isUserInRoom(r)) {
        const idx = this.state.rooms.findIndex((x) => x.id === r.id);
        if (idx >= 0) {
          this.state.rooms[idx] = r;
        } else {
          this.state.rooms.push(r);
        }
        myRoomsToSave.push(r);
      }
    }
    if (myRoomsToSave.length > 0) {
      this.state.rooms.sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));
      this.notify();
      await idbSaveRooms(myRoomsToSave);
    }

    const persisted = await this.mutateRoomsIndexOnServer({
      mode: 'upsert',
      upsertRooms: toUpsert,
    });

    if (persisted) {
      for (const r of toUpsert) {
        this.pendingUpsertRooms.delete(r.id);
        try {
          this.channel?.send({
            type: 'broadcast',
            event: 'chat:room_updated',
            payload: { room: r, clientInstanceId: this.clientInstanceId },
          });
        } catch {}
      }
    } else {
      for (const r of toUpsert) {
        this.recentlyUpsertedRooms.set(r.id, {
          room: r,
          expiresAt: Date.now() + 60_000,
        });
      }
    }

    return toUpsert;
  }

  /**
   * Sends an automated WMS system notification message into a Store Ops group.
   * Supports cross-store dispatch (when Store A triggers an update for Store B's group)
   * without leaking Store B's room into Store A's local sidebar or IndexedDB.
   */
  public async sendSystemGroupMessage(params: {
    storeName: string;
    storeCode?: string;
    text: string;
    contextTags?: ChatContextTag[];
    orderContext?: ChatOrderContext;
    eventType: string;
    actorName?: string;
  }): Promise<{ success: boolean; room?: ChatRoom; message?: ChatMessage; error?: string }> {
    const cleanText = String(params.text || '').trim();
    if (!cleanText && !params.orderContext) {
      return { success: false, error: 'Konten notifikasi sistem kosong.' };
    }

    const room = await this.ensureStoreOpsGroupRoom({
      storeName: params.storeName,
      storeCode: params.storeCode,
    });

    if (!room) {
      return { success: false, error: `Grup operasional untuk store "${params.storeName}" tidak dapat dibuat.` };
    }

    const me = String(this.currentSession?.username || '').trim().toLowerCase() || 'warehouse';
    const actorLabel =
      String(params.actorName || '').trim() ||
      this.currentSession?.name ||
      getUserPersonName(me) ||
      this.currentSession?.store_name ||
      'Sistem WMS';

    const senderInRoom = this.isUserInRoom(room, me);
    const now = new Date().toISOString();

    const newMsg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      room_id: room.id,
      sender_username: me,
      sender_name: actorLabel,
      sender_role: this.currentSession?.role || 'System',
      sender_store: this.currentSession?.store_name || undefined,
      text: cleanText,
      context_tags: params.contextTags && params.contextTags.length > 0 ? params.contextTags : undefined,
      order_context: params.orderContext,
      created_at: now,
      read_by: senderInRoom
        ? [
            {
              username: me,
              name: actorLabel,
              read_at: now,
            },
          ]
        : [],
      is_system_update: true,
      system_event_type: params.eventType,
      actor_name: actorLabel,
    };

    const minValidMs = this.getMinValidMessageTimeMs(room.id, room);
    const [localMsgs, serverHotMsgs] = await Promise.all([
      senderInRoom
        ? (async () => {
            const mem = this.state.messagesByRoom[room.id];
            return Array.isArray(mem) && mem.length > 0 ? mem : await idbGetRoomMessages(room.id);
          })()
        : Promise.resolve([] as ChatMessage[]),
      fetchSystemDocJson<ChatMessage[]>(`${ROOM_MSGS_DOC_PREFIX}${room.id}`).then((arr) =>
        Array.isArray(arr) ? arr : []
      ),
    ]);

    const existingMessages = mergeMessagesIdempotent(localMsgs, serverHotMsgs, minValidMs);
    const updatedMessages = mergeMessagesIdempotent(existingMessages, [newMsg], minValidMs);

    const previewLine =
      cleanText
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l && !/^[-─]+$/.test(l)) || `Update Pesanan #${params.orderContext?.order_id || ''}`;

    const notifiableRecipients = room.participants
      .map((p) => p.toLowerCase())
      .filter((pLower) => {
        if (pLower === me) return false;
        return shouldNotifyUserForStoreOpsMessage(room, me, pLower, null, this.currentSession);
      });

    const suppressedParticipants = new Set<string>(
      room.participants
        .map((p) => p.toLowerCase())
        .filter((pLower) => pLower === me || !notifiableRecipients.includes(pLower))
    );
    suppressedParticipants.add(me);

    const nextUnreadCounts: Record<string, number> = { ...(room.unread_counts || {}) };
    suppressedParticipants.forEach((pLower) => {
      nextUnreadCounts[pLower] = 0;
    });
    for (const pLower of notifiableRecipients) {
      nextUnreadCounts[pLower] = (Number(nextUnreadCounts[pLower]) || 0) + 1;
    }

    const baseUnreadBy = (room.unread_by || [])
      .map((u) => String(u || '').toLowerCase())
      .filter((u) => u && !suppressedParticipants.has(u));

    const updatedRoom: ChatRoom = {
      ...room,
      updated_at: now,
      last_message_id: newMsg.id,
      last_message_text: previewLine,
      last_message_sender: me,
      last_message_sender_name: actorLabel,
      last_message_at: now,
      unread_by: Array.from(new Set([...baseUnreadBy, ...notifiableRecipients])),
      unread_counts: nextUnreadCounts,
    };

    if (senderInRoom) {
      this.state.messagesByRoom[room.id] = updatedMessages;
      const rIdx = this.state.rooms.findIndex((r) => r.id === room.id);
      if (rIdx >= 0) {
        this.state.rooms[rIdx] = updatedRoom;
      } else {
        this.state.rooms.unshift(updatedRoom);
      }
      this.state.rooms.sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));
      this.notify();
      await idbSaveRoomMessages(room.id, updatedMessages);
    }

    try {
      this.channel?.send({
        type: 'broadcast',
        event: 'chat:new_message',
        payload: {
          room: updatedRoom,
          message: newMsg,
          clientInstanceId: this.clientInstanceId,
        },
      });
    } catch {}

    try {
      this.crossTabChannel?.postMessage({
        type: 'MESSAGE_UPDATED',
        roomId: room.id,
        message: newMsg,
        room: updatedRoom,
        clientInstanceId: this.clientInstanceId,
      });
    } catch {}

    await this.persistHotMessagesAndRoomIndex(updatedRoom, updatedMessages);

    return { success: true, room: updatedRoom, message: newMsg };
  }

  /**
   * Add or remove members in an existing Group Discussion Room (Admin, Superadmin, or Group Creator)
   */
  public async updateGroupMembers(
    roomId: string,
    participantUsernames: string[],
    updatedName?: string,
    updatedTopic?: string,
    allowSelfRemoval: boolean = false
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.currentSession) return { success: false, error: 'Sesi tidak ditemukan.' };
    const me = this.currentSession.username.trim().toLowerCase();

    const room = this.state.rooms.find((r) => r.id === roomId);
    if (!room || room.type !== 'group') {
      return { success: false, error: 'Ruang grup tidak ditemukan.' };
    }

    const isCreator = String(room.created_by || '').trim().toLowerCase() === me;
    const canManage =
      isSuperadmin(this.currentSession) ||
      Boolean(this.currentSession.permissions?.action_manage_chat_groups) ||
      isCreator;

    if (!canManage) {
      return {
        success: false,
        error: 'Hanya Pembuat Grup atau Admin yang dapat menambah atau mengatur anggota grup.',
      };
    }

    const creator = String(room.created_by || '').trim().toLowerCase();
    const cleanList = participantUsernames.map((u) => u.trim().toLowerCase()).filter(Boolean);

    // CRITICAL: Creator dan user yang sedang mengedit TIDAK BOLEH terlepas secara tidak sengaja
    // kecuali jika aksi ini adalah pemanggilan eksplisit leaveGroupRoom (allowSelfRemoval = true)
    const membersToInclude = allowSelfRemoval
      ? cleanList
      : [
          ...(creator ? [creator] : []),
          me,
          ...cleanList,
        ];

    const uniqueMembers = Array.from(new Set(membersToInclude));

    if (uniqueMembers.length === 0) {
      if (isProtectedStoreOpsGroup(room)) {
        return {
          success: false,
          error: 'Grup chat Manual & Alteration bersama Store bersifat permanen dan tidak dapat dikosongkan atau dihapus.',
        };
      }
      return this.deleteChatRoom(roomId);
    }

    const profiles: Record<string, ChatParticipantProfile> = { ...(room.participant_profiles || {}) };
    for (const uname of uniqueMembers) {
      if (!profiles[uname]) {
        const found = this.state.allUsersDirectory.find((u) => u.username.toLowerCase() === uname);
        profiles[uname] = found || {
          username: uname,
          name: getUserPersonName(uname) || uname,
          role: 'Operator',
        };
      }
    }

    const updatedRoom: ChatRoom = {
      ...room,
      name: updatedName?.trim() || room.name,
      topic: updatedTopic !== undefined ? updatedTopic.trim() || undefined : room.topic,
      participants: uniqueMembers,
      participant_profiles: profiles,
      updated_at: new Date().toISOString(),
    };

    await this.upsertRoomToServer(updatedRoom);
    return { success: true };
  }

  /**
   * Leave a group discussion room (any member, except permanent Store Ops MS & Alter groups)
   */
  public async leaveGroupRoom(roomId: string): Promise<{ success: boolean; error?: string }> {
    if (!this.currentSession) return { success: false, error: 'Sesi tidak ditemukan.' };
    const me = this.currentSession.username.trim().toLowerCase();
    const room = this.state.rooms.find((r) => r.id === roomId);
    if (!room || room.type !== 'group') {
      return { success: false, error: 'Ruang grup tidak ditemukan.' };
    }
    if (isProtectedStoreOpsGroup(room)) {
      return {
        success: false,
        error: 'Grup chat Manual & Alteration bersama Store bersifat permanen sehingga tidak dapat keluar atau dihapus.',
      };
    }
    const remaining = room.participants.filter((p) => p.toLowerCase() !== me);
    if (remaining.length === 0) {
      return this.deleteChatRoom(roomId);
    }
    return this.updateGroupMembers(roomId, remaining, room.name, room.topic, true);
  }

  /**
   * Delete a Chat Room (Direct 1-on-1 chat by its participant or Admin; Group room by Creator, Admin & Superadmin).
   * Store Ops ([MS & Alter]) groups are permanently locked against deletion for both Store and Warehouse Admin.
   */
  public async deleteChatRoom(roomId: string): Promise<{ success: boolean; error?: string }> {
    if (!this.currentSession) return { success: false, error: 'Sesi tidak ditemukan.' };
    const me = this.currentSession.username.trim().toLowerCase();
    const isAdmin =
      isSuperadmin(this.currentSession) ||
      Boolean(this.currentSession.permissions?.action_manage_chat_groups);

    const room = this.state.rooms.find((r) => r.id === roomId);
    if (
      isProtectedStoreOpsGroup(room) ||
      String(roomId || '').trim().toLowerCase().startsWith('group_ops_')
    ) {
      return {
        success: false,
        error:
          'Grup chat Manual Shipment & Alteration bersama Store tidak dapat dihapus oleh Store maupun Admin Warehouse.',
      };
    }

    const isCreator = room && String(room.created_by || '').trim().toLowerCase() === me;

    if (room && room.type === 'group' && !isAdmin && !isCreator) {
      return { success: false, error: 'Hanya Pembuat Grup, Admin, atau Superadmin yang dapat menghapus Ruang Diskusi Grup.' };
    }
    if (room && room.type === 'direct' && !isAdmin && !this.isUserInRoom(room, me)) {
      return { success: false, error: 'Anda tidak memiliki akses untuk menghapus percakapan ini.' };
    }

    const deletedAt = new Date().toISOString();
    this.deletedRoomTombstones[roomId] = deletedAt;
    saveLocalDeletedTombstones(this.deletedRoomTombstones);
    this.pendingUpsertRooms.delete(roomId);
    this.recentlyUpsertedRooms.delete(roomId);

    // 1. Optimistic local state + IndexedDB removal
    this.state.rooms = this.state.rooms.filter((r) => r.id !== roomId);
    delete this.state.messagesByRoom[roomId];
    if (this.state.activeRoomId === roomId) {
      this.state.activeRoomId = null;
    }
    this.notify();

    await idbDeleteRoom(roomId);

    // 2. Broadcast immediately to all other devices (including same-account HP/Laptop & other participants)
    try {
      this.channel?.send({
        type: 'broadcast',
        event: 'chat:room_updated',
        payload: {
          deletedRoomId: roomId,
          deletedAt,
          clientInstanceId: this.clientInstanceId,
        },
      });
    } catch {}

    try {
      this.crossTabChannel?.postMessage({
        type: 'ROOM_DELETED',
        roomId,
        deletedAt,
        clientInstanceId: this.clientInstanceId,
      });
    } catch {}

    // 3. Persist deletion tombstone & updated rooms index safely (CAS + fail-safe abort on read error)
    await this.mutateRoomsIndexOnServer({
      mode: 'delete',
      deleteRoomId: roomId,
      deletedAt,
    });
    await saveSystemDocJson(`${ROOM_MSGS_DOC_PREFIX}${roomId}`, []);

    return { success: true };
  }

  public async deleteGroupRoom(roomId: string): Promise<{ success: boolean; error?: string }> {
    return this.deleteChatRoom(roomId);
  }

  private runSerializedRoomIndexOp<T>(op: () => Promise<T>): Promise<T> {
    const next = this.roomIndexWriteQueue.then(op, op);
    this.roomIndexWriteQueue = next.catch(() => {});
    return next;
  }

  /**
   * Serialized, CAS-protected read-merge-write for `wms_chat_rooms_index_v1` & `wms_chat_deleted_rooms_v1`.
   * HARD SAFETY GUARANTEES:
   * 1. NEVER writes `wms_chat_rooms_index_v1` if reading the existing server index failed (prevents wiping rooms on network hiccups).
   * 2. Uses conditional `PATCH` (`updated_at=eq.<ts>`) + retry loop so concurrent writers never overwrite each other's rooms.
   */
  private async mutateRoomsIndexOnServer(
    options:
      | {
          mode: 'upsert';
          upsertRooms: ChatRoom[];
          patchRoomById?: Record<string, (serverRoom: ChatRoom | undefined) => ChatRoom>;
        }
      | {
          mode: 'delete';
          deleteRoomId: string;
          deletedAt: string;
        }
  ): Promise<boolean> {
    return this.runSerializedRoomIndexOp(async () => {
      const MAX_ATTEMPTS = 4;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const [indexRes, tombRes] = await Promise.all([
          fetchSystemDocJsonDetailed<ChatRoom[]>(ROOMS_INDEX_DOC_KEY),
          fetchSystemDocJsonDetailed<Record<string, string>>(ROOMS_TOMBSTONE_DOC_KEY),
        ]);

        // Guard: NEVER overwrite the shared global rooms index if reading failed or returned corrupted non-array data
        if (!indexRes.ok || !tombRes.ok || (indexRes.exists && !Array.isArray(indexRes.data))) {
          if (attempt < MAX_ATTEMPTS - 1) {
            await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
            continue;
          }
          console.warn('[LiveChat] Aborting rooms index write because server fetch failed (preserving existing rooms).');
          return false;
        }

        const serverRooms = Array.isArray(indexRes.data) ? indexRes.data : [];
        const serverTombstones =
          tombRes.data && typeof tombRes.data === 'object' ? tombRes.data : {};

        // Merge tombstones keeping newest timestamp per roomId
        const mergedTombstones: Record<string, string> = { ...serverTombstones };
        for (const [rid, ts] of Object.entries(this.deletedRoomTombstones)) {
          if (!rid || typeof ts !== 'string') continue;
          const prev = mergedTombstones[rid];
          if (!prev || new Date(ts).getTime() > new Date(prev).getTime()) {
            mergedTombstones[rid] = ts;
          }
        }

        let tombstonesDirty = false;
        if (options.mode === 'delete') {
          const prev = mergedTombstones[options.deleteRoomId];
          if (!prev || new Date(options.deletedAt).getTime() >= new Date(prev).getTime()) {
            mergedTombstones[options.deleteRoomId] = options.deletedAt;
            tombstonesDirty = true;
          }
        } else {
          for (const r of options.upsertRooms) {
            if (r?.id && mergedTombstones[r.id] && !isRoomDeletedByTombstone(r, mergedTombstones)) {
              delete mergedTombstones[r.id];
              tombstonesDirty = true;
            }
          }
        }

        this.deletedRoomTombstones = mergedTombstones;
        saveLocalDeletedTombstones(mergedTombstones);

        const map = new Map<string, ChatRoom>();
        let validServerCount = 0;
        for (const r of serverRooms) {
          if (r?.id && !isRoomDeletedByTombstone(r, mergedTombstones)) {
            map.set(r.id, r);
            validServerCount += 1;
          }
        }

        // Preserve any rooms pending upsert or created/updated in the last 20s on this client
        for (const [id, pendingRoom] of this.pendingUpsertRooms.entries()) {
          if (!isRoomDeletedByTombstone(pendingRoom, mergedTombstones)) {
            map.set(id, pendingRoom);
          }
        }
        const nowMs = Date.now();
        for (const [id, entry] of this.recentlyUpsertedRooms.entries()) {
          if (nowMs <= entry.expiresAt && !map.has(id) && !isRoomDeletedByTombstone(entry.room, mergedTombstones)) {
            map.set(id, entry.room);
          }
        }

        if (options.mode === 'delete') {
          map.delete(options.deleteRoomId);
        } else {
          for (const uRoom of options.upsertRooms) {
            if (!uRoom?.id || isRoomDeletedByTombstone(uRoom, mergedTombstones)) continue;
            const customMerge = options.patchRoomById?.[uRoom.id];
            const finalRoom = customMerge ? customMerge(map.get(uRoom.id)) : uRoom;
            if (finalRoom && !isRoomDeletedByTombstone(finalRoom, mergedTombstones)) {
              map.set(finalRoom.id, finalRoom);
            }
          }
        }

        const nextList = Array.from(map.values()).sort(
          (a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a)
        );

        // Extra Anti-Shrink Safety Guard on non-delete mutations
        if (options.mode === 'upsert' && nextList.length < validServerCount) {
          console.warn('[LiveChat] Blocked unexpected rooms index shrink during upsert:', {
            validServerCount,
            nextCount: nextList.length,
          });
          return false;
        }

        if (tombstonesDirty) {
          await saveSystemDocJson(ROOMS_TOMBSTONE_DOC_KEY, mergedTombstones);
        }

        if (indexRes.exists && indexRes.updatedAt) {
          const casResult = await patchSystemDocIfUnchanged(
            indexRes.sectionId || ROOMS_INDEX_DOC_KEY,
            indexRes.updatedAt,
            nextList
          );
          if (casResult === 'updated') {
            return true;
          }
          if (attempt < MAX_ATTEMPTS - 1) {
            await new Promise((r) => setTimeout(r, 100 + Math.floor(Math.random() * 150)));
            continue;
          }
          return false;
        } else {
          const created = await saveSystemDocJson(ROOMS_INDEX_DOC_KEY, nextList);
          if (created) return true;
          if (attempt < MAX_ATTEMPTS - 1) {
            await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
            continue;
          }
          return false;
        }
      }
      return false;
    });
  }

  private async upsertRoomToServer(room: ChatRoom): Promise<void> {
    this.pendingUpsertRooms.set(room.id, room);
    this.recentlyUpsertedRooms.set(room.id, {
      room,
      expiresAt: Date.now() + 20_000,
    });

    let persisted = false;
    try {
      const isMember = this.isUserInRoom(room);
      if (isMember) {
        // Update local state immediately only when current user belongs to this room
        const idx = this.state.rooms.findIndex((r) => r.id === room.id);
        if (idx >= 0) {
          this.state.rooms[idx] = room;
        } else {
          this.state.rooms.unshift(room);
        }
        this.state.rooms.sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));
        this.notify();

        await idbSaveRooms([room]);
      }

      persisted = await this.mutateRoomsIndexOnServer({
        mode: 'upsert',
        upsertRooms: [room],
      });

      try {
        this.channel?.send({
          type: 'broadcast',
          event: 'chat:room_updated',
          payload: {
            room,
            clientInstanceId: this.clientInstanceId,
          },
        });
      } catch {}

      try {
        this.crossTabChannel?.postMessage({
          type: 'ROOM_UPSERTED',
          room,
          clientInstanceId: this.clientInstanceId,
        });
      } catch {}
    } finally {
      if (persisted) {
        this.pendingUpsertRooms.delete(room.id);
      } else {
        // Keep room protected in pendingUpsertRooms + extend grace window so polling never drops it offline
        this.recentlyUpsertedRooms.set(room.id, {
          room,
          expiresAt: Date.now() + 60_000,
        });
      }
    }
  }

  /**
   * Send a new message in a room (Optimistic UI + WebSocket Broadcast + Tier 1/2/3 Storage)
   */
  public async sendMessage(params: {
    roomId: string;
    text: string;
    attachmentUrl?: string;
    contextTags?: ChatContextTag[];
    orderContext?: ChatOrderContext;
    replyTo?: ChatReplyQuote;
  }): Promise<{ success: boolean; message?: ChatMessage; error?: string }> {
    if (!this.currentSession?.username) {
      return { success: false, error: 'Silakan login terlebih dahulu.' };
    }

    const cleanText = String(params.text || '').trim();
    const hasAttachment = Boolean(params.attachmentUrl);
    const hasTags = Array.isArray(params.contextTags) && params.contextTags.length > 0;
    const attachedOrder = params.orderContext || this.pendingOrderContext || undefined;
    const hasOrder = Boolean(attachedOrder);

    if (!cleanText && !hasAttachment && !hasTags && !hasOrder) {
      return { success: false, error: 'Pesan tidak boleh kosong.' };
    }

    // Strict No-Base64 guard
    if (params.attachmentUrl && params.attachmentUrl.startsWith('data:')) {
      return {
        success: false,
        error: 'Gambar wajib diunggah ke Google Drive terlebih dahulu agar tidak membebani Supabase.',
      };
    }

    const room = this.state.rooms.find((r) => r.id === params.roomId);
    if (!room) {
      return { success: false, error: 'Ruang chat tidak ditemukan.' };
    }

    const me = this.currentSession.username.trim().toLowerCase();
    const myName =
      this.currentSession.name ||
      getUserPersonName(me) ||
      this.currentSession.store_name ||
      me;

    // Detect @mentions in message body
    const mentions = Array.from(
      new Set(
        (cleanText.match(/@([a-zA-Z0-9_\-]+)/g) || []).map((m) => m.slice(1).toLowerCase())
      )
    );

    const now = new Date().toISOString();
    const newMsg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      room_id: room.id,
      sender_username: me,
      sender_name: myName,
      sender_role: this.currentSession.role || 'Operator',
      sender_store: this.currentSession.store_name || undefined,
      text: cleanText,
      attachment_url: params.attachmentUrl || undefined,
      context_tags: params.contextTags && params.contextTags.length > 0 ? params.contextTags : undefined,
      order_context: attachedOrder,
      mentions: mentions.length > 0 ? mentions : undefined,
      reply_to: params.replyTo || undefined,
      created_at: now,
      read_by: [
        {
          username: me,
          name: myName,
          read_at: now,
        },
      ],
    };

    // Reset pending order context if it was used
    if (this.pendingOrderContext) {
      this.pendingOrderContext = null;
    }

    // 1. Optimistic Local Update + IndexedDB permanent save
    const minValidMs = this.getMinValidMessageTimeMs(room.id, room);
    const existingLocal = this.state.messagesByRoom[room.id] || (await idbGetRoomMessages(room.id));
    const updatedLocal = mergeMessagesIdempotent(existingLocal, [newMsg], minValidMs);
    this.state.messagesByRoom[room.id] = updatedLocal;

    const previewText = cleanText
      ? cleanText
      : hasAttachment
      ? '📷 Mengirim foto lampiran'
      : attachedOrder
      ? `📦 Diskusi Pesanan #${attachedOrder.order_id}`
      : `🏷️ Tag ${params.contextTags?.[0]?.code || ''}`;

    const otherParticipants = room.participants
      .map((p) => p.toLowerCase())
      .filter((p) => p !== me);
    const notifiableOthers = otherParticipants.filter((pLower) =>
      shouldNotifyUserForStoreOpsMessage(room, me, pLower, null, this.currentSession)
    );
    const suppressedInSend = new Set<string>(
      otherParticipants.filter((pLower) => !notifiableOthers.includes(pLower))
    );
    suppressedInSend.add(me);

    const nextUnreadCounts: Record<string, number> = { ...(room.unread_counts || {}) };
    suppressedInSend.forEach((pLower) => {
      nextUnreadCounts[pLower] = 0;
    });
    for (const pLower of notifiableOthers) {
      nextUnreadCounts[pLower] = (Number(nextUnreadCounts[pLower]) || 0) + 1;
    }

    const baseUnreadBy = (room.unread_by || [])
      .map((u) => String(u || '').toLowerCase())
      .filter((u) => u && !suppressedInSend.has(u));

    const updatedRoom: ChatRoom = {
      ...room,
      updated_at: now,
      last_message_id: newMsg.id,
      last_message_text: previewText,
      last_message_sender: me,
      last_message_sender_name: myName,
      last_message_at: now,
      unread_by: Array.from(new Set([...baseUnreadBy, ...notifiableOthers])),
      unread_counts: nextUnreadCounts,
    };

    const rIdx = this.state.rooms.findIndex((r) => r.id === room.id);
    if (rIdx >= 0) {
      this.state.rooms[rIdx] = updatedRoom;
    }
    this.state.rooms.sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));
    this.notify();

    // Clear typing indicator
    this.sendTypingIndicator(null);

    // 2. Broadcast immediately via WebSocket for 0-latency delivery to online users & other logged-in devices
    try {
      this.channel?.send({
        type: 'broadcast',
        event: 'chat:new_message',
        payload: {
          room: updatedRoom,
          message: newMsg,
          clientInstanceId: this.clientInstanceId,
        },
      });
    } catch {}

    // 3. Persist to IndexedDB & Supabase Hot Store (with Cold Archive if > 150 msgs)
    await idbSaveRoomMessages(room.id, updatedLocal);
    await this.persistHotMessagesAndRoomIndex(updatedRoom, updatedLocal);

    return { success: true, message: newMsg };
  }

  private async persistHotMessagesAndRoomIndex(
    updatedRoom: ChatRoom,
    allMessages: ChatMessage[]
  ): Promise<void> {
    this.pendingUpsertRooms.set(updatedRoom.id, updatedRoom);
    this.recentlyUpsertedRooms.set(updatedRoom.id, {
      room: updatedRoom,
      expiresAt: Date.now() + 20_000,
    });
    let hotMessages = allMessages;

    if (hotMessages.length > HOT_MESSAGE_LIMIT_PER_ROOM) {
      hotMessages = hotMessages.slice(-HOT_MESSAGE_LIMIT_PER_ROOM);
    }

    const tombRes = await fetchSystemDocJsonDetailed<Record<string, string>>(ROOMS_TOMBSTONE_DOC_KEY);
    if (tombRes.ok && tombRes.data && typeof tombRes.data === 'object') {
      Object.assign(this.deletedRoomTombstones, tombRes.data);
      saveLocalDeletedTombstones(this.deletedRoomTombstones);
    }

    // If this room was deleted by another device while we were persisting, abort so we don't resurrect it
    if (isRoomDeletedByTombstone(updatedRoom, this.deletedRoomTombstones)) {
      this.pendingUpsertRooms.delete(updatedRoom.id);
      await this.handleIncomingRoomDeleted(updatedRoom.id, this.deletedRoomTombstones[updatedRoom.id]);
      return;
    }

    await saveSystemDocJson(`${ROOM_MSGS_DOC_PREFIX}${updatedRoom.id}`, hotMessages);

    const saved = await this.mutateRoomsIndexOnServer({
      mode: 'upsert',
      upsertRooms: [updatedRoom],
    });
    if (saved) {
      this.pendingUpsertRooms.delete(updatedRoom.id);
    } else {
      this.recentlyUpsertedRooms.set(updatedRoom.id, {
        room: updatedRoom,
        expiresAt: Date.now() + 60_000,
      });
    }
    if (this.isUserInRoom(updatedRoom)) {
      await idbSaveRooms([updatedRoom]);
    }
  }

  /**
   * Edit a message (Allowed ONLY within 5 minutes AND if unread by others)
   */
  public async editMessage(
    roomId: string,
    messageId: string,
    newText: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.currentSession?.username) {
      return { success: false, error: 'Silakan login terlebih dahulu.' };
    }

    const cleanText = String(newText || '').trim();
    if (!cleanText) {
      return { success: false, error: 'Teks pesan tidak boleh kosong.' };
    }

    const me = this.currentSession.username.trim().toLowerCase();
    const msgs = this.state.messagesByRoom[roomId] || (await idbGetRoomMessages(roomId));
    const target = msgs.find((m) => m.id === messageId);

    if (!target) {
      return { success: false, error: 'Pesan tidak ditemukan.' };
    }

    // Re-verify against latest server state to ensure recipient hasn't just read it!
    const serverHot = await fetchSystemDocJson<ChatMessage[]>(`${ROOM_MSGS_DOC_PREFIX}${roomId}`);
    const latestTarget =
      (Array.isArray(serverHot) && serverHot.find((m) => m.id === messageId)) || target;

    const check = canModifyMessage(latestTarget, me);
    if (!check.allowed) {
      // Sync local state with latestTarget so UI reflects the read lock
      const synced = mergeMessagesIdempotent(msgs, [latestTarget]);
      this.state.messagesByRoom[roomId] = synced;
      this.notify();
      return { success: false, error: check.reason };
    }

    const now = new Date().toISOString();
    const updatedMsg: ChatMessage = {
      ...latestTarget,
      text: cleanText,
      is_edited: true,
      edited_at: now,
    };

    const updatedMsgs = mergeMessagesIdempotent(msgs, [updatedMsg]);
    this.state.messagesByRoom[roomId] = updatedMsgs;

    const room = this.state.rooms.find((r) => r.id === roomId);
    let updatedRoom = room;
    if (room && room.last_message_id === messageId) {
      updatedRoom = {
        ...room,
        last_message_text: `${cleanText} (Diedit)`,
        updated_at: now,
      };
      const rIdx = this.state.rooms.findIndex((r) => r.id === roomId);
      if (rIdx >= 0) this.state.rooms[rIdx] = updatedRoom;
    }

    this.notify();

    try {
      this.channel?.send({
        type: 'broadcast',
        event: 'chat:message_updated',
        payload: {
          roomId,
          message: updatedMsg,
          room: updatedRoom,
          clientInstanceId: this.clientInstanceId,
        },
      });
    } catch {}

    try {
      this.crossTabChannel?.postMessage({
        type: 'MESSAGE_UPDATED',
        roomId,
        message: updatedMsg,
        room: updatedRoom,
        clientInstanceId: this.clientInstanceId,
      });
    } catch {}

    await idbSaveRoomMessages(roomId, updatedMsgs);
    if (updatedRoom) {
      await this.persistHotMessagesAndRoomIndex(updatedRoom, updatedMsgs);
    } else {
      await saveSystemDocJson(
        `${ROOM_MSGS_DOC_PREFIX}${roomId}`,
        updatedMsgs.slice(-HOT_MESSAGE_LIMIT_PER_ROOM)
      );
    }

    return { success: true };
  }

  /**
   * Update additive order_context metadata on an interactive chat card (e.g. Store confirms "Sudah Kirim").
   * Safely merges with latest server hot messages, broadcasts via Realtime + CrossTab, and persists.
   */
  public async updateMessageOrderContext(
    roomId: string,
    messageId: string,
    patch: Partial<ChatOrderContext>,
    alsoConfirmMatchingReminder?: { orderId: string; targetStore?: string }
  ): Promise<{ success: boolean; message?: ChatMessage; error?: string }> {
    if (!roomId || !messageId) {
      return { success: false, error: 'Parameter roomId/messageId tidak valid.' };
    }

    const room = this.state.rooms.find((r) => r.id === roomId);
    const minValidMs = this.getMinValidMessageTimeMs(roomId, room);

    const [localMsgs, serverHot] = await Promise.all([
      (async () => {
        const mem = this.state.messagesByRoom[roomId];
        return Array.isArray(mem) && mem.length > 0 ? mem : await idbGetRoomMessages(roomId);
      })(),
      fetchSystemDocJson<ChatMessage[]>(`${ROOM_MSGS_DOC_PREFIX}${roomId}`).then((arr) =>
        Array.isArray(arr) ? arr : []
      ),
    ]);

    const mergedBase = mergeMessagesIdempotent(localMsgs, serverHot, minValidMs);
    const matchOrderId = String(alsoConfirmMatchingReminder?.orderId || '')
      .replace(/^#/, '')
      .trim()
      .toUpperCase();
    const matchStoreLower = String(alsoConfirmMatchingReminder?.targetStore || '')
      .trim()
      .toLowerCase();

    const patchedMessages: ChatMessage[] = [];
    let primaryUpdated: ChatMessage | undefined;

    for (const m of mergedBase) {
      if (!m || m.is_deleted || !m.order_context) continue;
      const isExact = m.id === messageId;
      const isMatchingReminder =
        Boolean(matchOrderId) &&
        m.order_context.action_type === 'store_kirim_gudang_reminder' &&
        String(m.order_context.order_id || '').replace(/^#/, '').trim().toUpperCase() === matchOrderId &&
        (!matchStoreLower ||
          !m.order_context.target_store ||
          m.order_context.target_store.trim().toLowerCase() === matchStoreLower);

      if (!isExact && !isMatchingReminder) continue;

      const updated: ChatMessage = {
        ...m,
        order_context: {
          ...m.order_context,
          ...patch,
        },
      };
      patchedMessages.push(updated);
      if (isExact) primaryUpdated = updated;
    }

    if (patchedMessages.length === 0) {
      return { success: false, error: 'Pesan reminder tidak ditemukan di ruang chat.' };
    }

    const updatedMsgs = mergeMessagesIdempotent(mergedBase, patchedMessages, minValidMs);
    this.state.messagesByRoom[roomId] = updatedMsgs;
    this.notify();

    for (const updatedMsg of patchedMessages) {
      try {
        this.channel?.send({
          type: 'broadcast',
          event: 'chat:message_updated',
          payload: {
            roomId,
            message: updatedMsg,
            room,
            clientInstanceId: this.clientInstanceId,
          },
        });
      } catch {}

      try {
        this.crossTabChannel?.postMessage({
          type: 'MESSAGE_UPDATED',
          roomId,
          message: updatedMsg,
          room,
          clientInstanceId: this.clientInstanceId,
        });
      } catch {}
    }

    await idbSaveRoomMessages(roomId, updatedMsgs);
    await saveSystemDocJson(
      `${ROOM_MSGS_DOC_PREFIX}${roomId}`,
      updatedMsgs.slice(-HOT_MESSAGE_LIMIT_PER_ROOM)
    );

    return { success: true, message: primaryUpdated || patchedMessages[0] };
  }

  /**
   * Delete / recall a message (Allowed ONLY within 5 minutes AND if unread by others; leaves audit marker)
   */
  public async deleteMessage(
    roomId: string,
    messageId: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.currentSession?.username) {
      return { success: false, error: 'Silakan login terlebih dahulu.' };
    }

    const me = this.currentSession.username.trim().toLowerCase();
    const myName =
      this.currentSession.name ||
      getUserPersonName(me) ||
      this.currentSession.store_name ||
      me;

    const msgs = this.state.messagesByRoom[roomId] || (await idbGetRoomMessages(roomId));
    const target = msgs.find((m) => m.id === messageId);
    if (!target) {
      return { success: false, error: 'Pesan tidak ditemukan.' };
    }

    // Re-verify against latest server state to ensure recipient hasn't read it yet
    const serverHot = await fetchSystemDocJson<ChatMessage[]>(`${ROOM_MSGS_DOC_PREFIX}${roomId}`);
    const latestTarget =
      (Array.isArray(serverHot) && serverHot.find((m) => m.id === messageId)) || target;

    const check = canModifyMessage(latestTarget, me);
    if (!check.allowed) {
      const synced = mergeMessagesIdempotent(msgs, [latestTarget]);
      this.state.messagesByRoom[roomId] = synced;
      this.notify();
      return { success: false, error: check.reason };
    }

    const now = new Date().toISOString();
    const deletedMsg: ChatMessage = {
      ...latestTarget,
      text: '',
      attachment_url: undefined,
      context_tags: undefined,
      order_context: undefined,
      reactions: undefined,
      is_deleted: true,
      deleted_at: now,
      deleted_by: myName,
    };

    const updatedMsgs = mergeMessagesIdempotent(msgs, [deletedMsg]);
    this.state.messagesByRoom[roomId] = updatedMsgs;

    const room = this.state.rooms.find((r) => r.id === roomId);
    let updatedRoom = room;
    if (room && room.last_message_id === messageId) {
      updatedRoom = {
        ...room,
        last_message_text: `🚫 Pesan telah dihapus oleh ${myName}`,
        updated_at: now,
      };
      const rIdx = this.state.rooms.findIndex((r) => r.id === roomId);
      if (rIdx >= 0) this.state.rooms[rIdx] = updatedRoom;
    }

    this.notify();

    try {
      this.channel?.send({
        type: 'broadcast',
        event: 'chat:message_updated',
        payload: {
          roomId,
          message: deletedMsg,
          room: updatedRoom,
          clientInstanceId: this.clientInstanceId,
        },
      });
    } catch {}

    try {
      this.crossTabChannel?.postMessage({
        type: 'MESSAGE_UPDATED',
        roomId,
        message: deletedMsg,
        room: updatedRoom,
        clientInstanceId: this.clientInstanceId,
      });
    } catch {}

    await idbSaveRoomMessages(roomId, updatedMsgs);
    if (updatedRoom) {
      await this.persistHotMessagesAndRoomIndex(updatedRoom, updatedMsgs);
    } else {
      await saveSystemDocJson(
        `${ROOM_MSGS_DOC_PREFIX}${roomId}`,
        updatedMsgs.slice(-HOT_MESSAGE_LIMIT_PER_ROOM)
      );
    }

    return { success: true };
  }

  /**
   * Toggle an emoji reaction on a message (Optimistic 0ms UI + Broadcast + Supabase Hot Store)
   */
  public async toggleMessageReaction(
    roomId: string,
    messageId: string,
    emoji: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.currentSession?.username) {
      return { success: false, error: 'Silakan login terlebih dahulu.' };
    }
    const cleanEmoji = String(emoji || '').trim();
    if (!roomId || !messageId || !cleanEmoji) {
      return { success: false, error: 'Data reaksi tidak valid.' };
    }

    const me = this.currentSession.username.trim().toLowerCase();
    const msgs = this.state.messagesByRoom[roomId] || (await idbGetRoomMessages(roomId));
    const target = msgs.find((m) => m.id === messageId);
    if (!target || target.is_deleted) {
      return { success: false, error: 'Pesan tidak ditemukan atau telah dihapus.' };
    }

    const currentReactions: Record<string, string[]> = {};
    if (target.reactions && typeof target.reactions === 'object') {
      for (const [k, users] of Object.entries(target.reactions)) {
        if (Array.isArray(users) && users.length > 0) {
          currentReactions[k] = Array.from(new Set(users.map((u) => String(u || '').trim().toLowerCase()).filter(Boolean)));
        }
      }
    }

    const existingList = currentReactions[cleanEmoji] || [];
    const hasReacted = existingList.includes(me);
    const nextList = hasReacted
      ? existingList.filter((u) => u !== me)
      : [...existingList, me];

    if (nextList.length > 0) {
      currentReactions[cleanEmoji] = nextList;
    } else {
      delete currentReactions[cleanEmoji];
    }

    const updatedMsg: ChatMessage = {
      ...target,
      reactions: Object.keys(currentReactions).length > 0 ? currentReactions : undefined,
    };

    const updatedMsgs = mergeMessagesIdempotent(msgs, [updatedMsg]);
    this.state.messagesByRoom[roomId] = updatedMsgs;
    this.notify();

    try {
      this.channel?.send({
        type: 'broadcast',
        event: 'chat:message_updated',
        payload: {
          roomId,
          message: updatedMsg,
          clientInstanceId: this.clientInstanceId,
        },
      });
    } catch {}

    try {
      this.crossTabChannel?.postMessage({
        type: 'MESSAGE_UPDATED',
        roomId,
        message: updatedMsg,
        clientInstanceId: this.clientInstanceId,
      });
    } catch {}

    await idbSaveRoomMessages(roomId, updatedMsgs);
    await saveSystemDocJson(
      `${ROOM_MSGS_DOC_PREFIX}${roomId}`,
      updatedMsgs.slice(-HOT_MESSAGE_LIMIT_PER_ROOM)
    );

    return { success: true };
  }

  /**
   * Marks all messages in a room as read (✓✓) by the current user
   */
  public async markRoomAsRead(roomId: string): Promise<void> {
    if (!this.currentSession?.username) return;
    const me = this.currentSession.username.trim().toLowerCase();
    const myName =
      this.currentSession.name ||
      getUserPersonName(me) ||
      this.currentSession.store_name ||
      me;
    const now = new Date().toISOString();

    const receipt: ChatReadReceipt = {
      username: me,
      name: myName,
      read_at: now,
    };

    const msgs = this.state.messagesByRoom[roomId] || (await idbGetRoomMessages(roomId));
    let anyMsgUpdated = false;

    const updatedMsgs = msgs.map((m) => {
      const alreadyRead = Array.isArray(m.read_by) && m.read_by.some((r) => r.username.toLowerCase() === me);
      if (alreadyRead) return m;
      anyMsgUpdated = true;
      return {
        ...m,
        read_by: [...(m.read_by || []), receipt],
      };
    });

    if (anyMsgUpdated) {
      this.state.messagesByRoom[roomId] = updatedMsgs;
      await idbSaveRoomMessages(roomId, updatedMsgs);
    }

    const roomIdx = this.state.rooms.findIndex((r) => r.id === roomId);
    let roomChanged = false;
    let updatedRoom: ChatRoom | undefined;

    if (roomIdx >= 0) {
      const room = this.state.rooms[roomIdx];
      if (isRoomDeletedByTombstone(room, this.deletedRoomTombstones)) {
        return;
      }
      const wasUnread =
        (Array.isArray(room.unread_by) && room.unread_by.includes(me)) ||
        (room.unread_counts && (room.unread_counts[me] || 0) > 0);

      if (wasUnread) {
        roomChanged = true;
        updatedRoom = {
          ...room,
          unread_by: (room.unread_by || []).filter((u) => u.toLowerCase() !== me),
          unread_counts: {
            ...(room.unread_counts || {}),
            [me]: 0,
          },
        };
        this.state.rooms[roomIdx] = updatedRoom;
      }
    }

    if (anyMsgUpdated || roomChanged) {
      this.notify();

      try {
        this.channel?.send({
          type: 'broadcast',
          event: 'chat:messages_read',
          payload: {
            roomId,
            reader: receipt,
            clientInstanceId: this.clientInstanceId,
          },
        });
      } catch {}

      if (anyMsgUpdated) {
        await saveSystemDocJson(
          `${ROOM_MSGS_DOC_PREFIX}${roomId}`,
          updatedMsgs.slice(-HOT_MESSAGE_LIMIT_PER_ROOM)
        );
      }

      if (updatedRoom) {
        await this.mutateRoomsIndexOnServer({
          mode: 'upsert',
          upsertRooms: [updatedRoom],
          patchRoomById: {
            [updatedRoom.id]: (serverRoom) => {
              const base = serverRoom || updatedRoom;
              return {
                ...base,
                unread_by: (base.unread_by || []).filter((u) => u.toLowerCase() !== me),
                unread_counts: {
                  ...(base.unread_counts || {}),
                  [me]: 0,
                },
              };
            },
          },
        });
        await idbSaveRooms([updatedRoom]);
      }
    }
  }

  // ===========================================================================
  // INCOMING REALTIME EVENT HANDLERS
  // ===========================================================================

  private async handleIncomingBroadcastMessage(room: ChatRoom, message: ChatMessage) {
    if (!this.currentSession?.username) return;
    const me = this.currentSession.username.trim().toLowerCase();
    if (!this.isUserInRoom(room, me)) return;

    const minValidMs = this.getMinValidMessageTimeMs(room.id, room);
    const existingMsgs = this.state.messagesByRoom[room.id] || (await idbGetRoomMessages(room.id));
    const alreadyExists = existingMsgs.some((m) => m.id === message.id);
    const mergedMsgs = mergeMessagesIdempotent(existingMsgs, [message], minValidMs);
    this.state.messagesByRoom[room.id] = mergedMsgs;
    await idbSaveRoomMessages(room.id, mergedMsgs);

    const isCurrentlyViewingRoom =
      this.state.activeRoomId === room.id &&
      (this.state.isFloatingOpen ||
        (typeof window !== 'undefined' &&
          ((window as any).__wms_active_page === 'live_chat' ||
            window.location.pathname.includes('live-chat'))));

    const allowOpsNotify = shouldNotifyUserForStoreOpsMessage(
      room,
      message.sender_username,
      me,
      this.currentSession
    );

    let finalRoom = room;
    if (message.sender_username.toLowerCase() === me || !allowOpsNotify) {
      finalRoom = {
        ...room,
        unread_by: (room.unread_by || []).filter((u) => String(u || '').toLowerCase() !== me),
        unread_counts: {
          ...(room.unread_counts || {}),
          [me]: 0,
        },
      };
    }

    if (isCurrentlyViewingRoom && message.sender_username.toLowerCase() !== me) {
      // Auto mark as read immediately!
      await this.markRoomAsRead(room.id);
    } else {
      const rIdx = this.state.rooms.findIndex((r) => r.id === room.id);
      if (rIdx >= 0) {
        this.state.rooms[rIdx] = finalRoom;
      } else {
        this.state.rooms.unshift(finalRoom);
      }
      this.state.rooms.sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));
      await idbSaveRooms([finalRoom]);
    }

    // Always notify UI listeners so active chat room re-renders with new message (text/photo) instantly
    this.notify();

    if (
      !alreadyExists &&
      message.sender_username.toLowerCase() !== me &&
      !isCurrentlyViewingRoom &&
      allowOpsNotify &&
      !this.notifiedMessageIds.has(message.id)
    ) {
      this.notifiedMessageIds.add(message.id);
      savePersistedNotifiedOrderIds(this.notifiedMessageIds);
      void syncNotifiedOrdersToServiceWorker(Array.from(this.notifiedMessageIds));

      playNewTaskChime();
      vibrateDevice([200, 100, 200]);
      this.state.incomingToastMessage = { message, room: finalRoom };
      this.incomingListeners.forEach((fn) => {
        try {
          fn(finalRoom, message);
        } catch {}
      });

      const textLower = (message.text || '').toLowerCase();
      const isMentioned =
        (Array.isArray(message.mentions) && (message.mentions.includes(me) || message.mentions.includes('semua') || message.mentions.includes('all'))) ||
        textLower.includes(`@${me}`) ||
        textLower.includes('@semua') ||
        textLower.includes('@all');

      const notifTitle = isMentioned
        ? `🔔 [${finalRoom.name || 'Grup'}] ${message.sender_name} menandai Anda!`
        : finalRoom.type === 'group'
        ? `💬 [${finalRoom.name}] ${message.sender_name}`
        : `💬 Pesan dari ${message.sender_name}`;
      void showPushNotification(notifTitle, {
        body: message.text || '📷 Mengirim lampiran foto',
        tag: `wms-chat-${finalRoom.id}`,
        url: '/live-chat',
        page: 'live_chat',
        roomId: finalRoom.id,
        roomName: finalRoom.name || message.sender_name,
        actions: [
          {
            action: 'chat_reply',
            type: 'text',
            title: '💬 Balas Cepat',
            placeholder: 'Ketik balasan pesan...',
          },
          {
            action: 'chat_mark_read',
            title: '✓✓ Tandai Dibaca',
          },
        ],
      });
    }

    this.notify();
  }

  private async handleIncomingMessageUpdate(
    roomId: string,
    updatedMessage: ChatMessage,
    updatedRoom?: ChatRoom
  ) {
    if (!this.currentSession?.username) return;
    const me = this.currentSession.username.trim().toLowerCase();

    const minValidMs = this.getMinValidMessageTimeMs(roomId, updatedRoom);
    const existingMsgs = this.state.messagesByRoom[roomId] || (await idbGetRoomMessages(roomId));
    const merged = mergeMessagesIdempotent(existingMsgs, [updatedMessage], minValidMs);
    this.state.messagesByRoom[roomId] = merged;
    await idbSaveRoomMessages(roomId, merged);

    if (updatedRoom && this.isUserInRoom(updatedRoom, me)) {
      const rIdx = this.state.rooms.findIndex((r) => r.id === roomId);
      if (rIdx >= 0) {
        this.state.rooms[rIdx] = updatedRoom;
      }
      await idbSaveRooms([updatedRoom]);
    }

    this.notify();
  }

  private async handleIncomingReadReceipt(roomId: string, reader: ChatReadReceipt) {
    const existingMsgs = this.state.messagesByRoom[roomId] || (await idbGetRoomMessages(roomId));
    if (existingMsgs.length === 0) return;

    const readerUser = reader.username.toLowerCase();
    let changed = false;

    const nextMsgs = existingMsgs.map((m) => {
      const hasRead = Array.isArray(m.read_by) && m.read_by.some((r) => r.username.toLowerCase() === readerUser);
      if (hasRead) return m;
      changed = true;
      return {
        ...m,
        read_by: [...(m.read_by || []), reader],
      };
    });

    if (changed) {
      this.state.messagesByRoom[roomId] = nextMsgs;
      await idbSaveRoomMessages(roomId, nextMsgs);
      this.notify();
    }
  }

  private async handleIncomingRoomUpsert(room: ChatRoom) {
    if (!this.currentSession?.username) return;
    if (isRoomDeletedByTombstone(room, this.deletedRoomTombstones)) return;
    const me = this.currentSession.username.trim().toLowerCase();
    if (!this.isUserInRoom(room, me)) {
      // If current user was removed from group
      this.state.rooms = this.state.rooms.filter((r) => r.id !== room.id);
      delete this.state.messagesByRoom[room.id];
      await idbDeleteRoom(room.id);
      if (this.state.activeRoomId === room.id) {
        this.state.activeRoomId = null;
      }
      this.notify();
      return;
    }

    const rIdx = this.state.rooms.findIndex((r) => r.id === room.id);
    const isBrandNewRoom = rIdx < 0;
    if (rIdx >= 0) {
      this.state.rooms[rIdx] = room;
    } else {
      this.state.rooms.unshift(room);
    }
    this.state.rooms.sort((a, b) => this.getRoomSortTime(b) - this.getRoomSortTime(a));
    await idbSaveRooms([room]);

    if (isBrandNewRoom && room.type === 'group' && room.created_by.toLowerCase() !== me) {
      playNewTaskChime();
    }

    this.notify();
  }

  private async handleIncomingRoomDeleted(roomId: string, deletedAt?: string) {
    const ts = deletedAt || new Date().toISOString();
    const prevTs = this.deletedRoomTombstones[roomId];
    if (!prevTs || new Date(ts).getTime() > new Date(prevTs).getTime()) {
      this.deletedRoomTombstones[roomId] = ts;
      saveLocalDeletedTombstones(this.deletedRoomTombstones);
    }
    this.pendingUpsertRooms.delete(roomId);
    this.recentlyUpsertedRooms.delete(roomId);
    this.state.rooms = this.state.rooms.filter((r) => r.id !== roomId);
    delete this.state.messagesByRoom[roomId];
    if (this.state.activeRoomId === roomId) {
      this.state.activeRoomId = null;
    }
    if (this.state.incomingToastMessage?.room?.id === roomId) {
      this.state.incomingToastMessage = null;
    }
    await idbDeleteRoom(roomId);
    this.notify();
  }
}

export const liveChatManager = new LiveChatManager();
