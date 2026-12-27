import { AgendaEvent } from '../types';
import { getGdriveConfig } from './gdriveUpload';
import { getAgendaEvents, saveAgendaEvent } from './supabase';

import { DEFAULT_GDRIVE_GAS_URL, getStoredGasEndpoint } from './settings';

export interface GCalSyncResponse {
  success: boolean;
  google_event_id?: string | null;
  message?: string;
  error?: string;
}

export interface GCalFetchedEvent {
  google_event_id: string;
  wms_id?: string | null;
  title: string;
  description: string;
  location: string;
  start_date: string;
  end_date: string;
  start_time: string;
  end_time: string;
  is_all_day: boolean;
  pic?: string;
  category?: string;
  updated_at?: string;
}

export const LAST_GCAL_SYNC_KEY = 'wms_last_gcal_sync_timestamp';

const DEAD_GAS_IDS = [
  'AKfycbwnGgT',
  'AKfycbyO4tMN',
  'AKfycbwqoG7_rD_kLdO48x4W0-3f4m2A-xK7eH9fQp_6_h3Y',
  'AKfycby4J497I-m4H99KSvBDkkSr6_kn9BoIDwALRa3lE1ZiPyJPIAd0AYE6-r6yqCdFONmpSg',
];

const GCAL_FETCH_TIMEOUT_MS = 20000;

function isValidGasUrl(url?: string): boolean {
  const clean = String(url || '').trim();
  if (!clean || !clean.startsWith('https://script.google.com/')) return false;
  return !DEAD_GAS_IDS.some((deadId) => clean.includes(deadId));
}

/**
 * Daftar kandidat endpoint GAS berurutan dengan fallback akhir DEFAULT_GDRIVE_GAS_URL
 */
function getGasEndpointCandidates(): string[] {
  const candidates: string[] = [];
  const pushUnique = (u?: string) => {
    const clean = String(u || '').trim();
    if (!isValidGasUrl(clean)) return;
    if (!candidates.includes(clean)) candidates.push(clean);
  };
  try {
    const { gasUrl } = getGdriveConfig();
    pushUnique(gasUrl);
    pushUnique(getStoredGasEndpoint());
  } catch {
    // ignore storage lookup errors
  }
  pushUnique(DEFAULT_GDRIVE_GAS_URL);
  return candidates;
}

/**
 * Terjemahkan error jaringan mentah browser (Firefox/Chrome) ke pesan Indonesia yang mudah dipahami
 */
export function formatGcalFriendlyError(rawErr: unknown): string {
  const msg = rawErr instanceof Error ? rawErr.message : String(rawErr || '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('networkerror') ||
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('aborted') ||
    lower.includes('timeout')
  ) {
    return 'Koneksi ke Google Calendar gagal (jaringan terputus atau diblokir browser). Pastikan internet stabil / izinkan script.google.com, lalu coba lagi.';
  }
  return msg || 'Gagal menghubungi layanan Google Calendar.';
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = GCAL_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function isTransientNetworkError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : '';
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    name === 'TypeError' ||
    name === 'AbortError' ||
    msg.includes('networkerror') ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('aborted')
  );
}

async function postToGasWithRetry<T = any>(
  payload: Record<string, any>,
  options?: { allowGetFallbackForFetch?: boolean }
): Promise<T> {
  const endpoints = getGasEndpointCandidates();
  if (endpoints.length === 0) {
    throw new Error('Endpoint GAS belum dikonfigurasi.');
  }

  let lastError: unknown = null;

  for (const endpoint of endpoints) {
    // 1. POST dengan 1x retry (backoff 700ms) untuk gangguan redirect 302 sesaat
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: Gagal menghubungi Google Apps Script`);
        }
        return (await res.json()) as T;
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isTransientNetworkError(err)) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
        break;
      }
    }

    // 2. Fallback GET khusus read-only fetchGoogleCalendar (mengatasi blokir POST->302 Firefox ETP)
    if (options?.allowGetFallbackForFetch && payload.action === 'fetchGoogleCalendar') {
      try {
        const params = new URLSearchParams({ action: 'fetchGoogleCalendar' });
        if (payload.startDate) params.set('startDate', String(payload.startDate));
        if (payload.endDate) params.set('endDate', String(payload.endDate));
        const res = await fetchWithTimeout(`${endpoint}?${params.toString()}`, {
          method: 'GET',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: Gagal mengambil data dari Google Apps Script`);
        }
        const data = (await res.json()) as any;
        if (data && Array.isArray(data.events)) {
          return data as T;
        }
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError || 'Network error'));
}

/**
 * Mengirim 1 event agenda WMS ke Google Calendar (Create, Update, atau Delete)
 */
export async function syncEventToGoogleCalendar(
  event: AgendaEvent,
  isDelete: boolean = false
): Promise<GCalSyncResponse> {
  try {
    const payload = {
      action: 'syncCalendarEvent',
      eventData: {
        id: event.id,
        google_event_id: event.google_event_id || null,
        title: event.title,
        description: event.description || '',
        start_date: event.start_date,
        end_date: event.end_date || event.start_date,
        start_time: event.start_time || '',
        end_time: event.end_time || '',
        is_all_day: Boolean(event.is_all_day),
        category: event.category,
        location: event.location || '',
        pic: event.pic || '',
        is_delete: isDelete,
      },
    };

    const data = await postToGasWithRetry<GCalSyncResponse>(payload);
    return data;
  } catch (err: unknown) {
    const friendly = formatGcalFriendlyError(err);
    console.warn('[GCalSync] Gagal sync event ke Google Calendar:', err);
    return { success: false, error: friendly };
  }
}

/**
 * Menarik daftar event dari Google Calendar akun Google admin via GAS
 */
export async function fetchEventsFromGoogleCalendar(
  startDate?: string,
  endDate?: string
): Promise<{ success: boolean; events: GCalFetchedEvent[]; error?: string }> {
  try {
    const payload = {
      action: 'fetchGoogleCalendar',
      startDate: startDate || null,
      endDate: endDate || null,
    };

    const data = await postToGasWithRetry<any>(payload, { allowGetFallbackForFetch: true });
    if (data && data.success && Array.isArray(data.events)) {
      return { success: true, events: data.events };
    }

    return {
      success: false,
      events: [],
      error: formatGcalFriendlyError(data?.error || 'Respons Google Calendar tidak valid.'),
    };
  } catch (err: unknown) {
    const friendly = formatGcalFriendlyError(err);
    console.warn('[GCalSync] Gagal menarik event dari Google Calendar:', err);
    return { success: false, events: [], error: friendly };
  }
}

let isReconcilingInProgress = false;

/**
 * Rekonsiliasi 2-Arah Penuh antara WMS Agenda dan Google Calendar
 * Menarik event dari Google Calendar dan memasukkannya ke database WMS jika belum ada
 */
import { deleteAgendaEvent } from './supabase';

export async function reconcileGoogleCalendarTwoWay(
  onProgress?: (status: string) => void
): Promise<{ added: number; updated: number; deleted: number; totalGcal: number }> {
  if (isReconcilingInProgress) {
    return { added: 0, updated: 0, deleted: 0, totalGcal: 0 };
  }
  isReconcilingInProgress = true;

  try {
    if (onProgress) onProgress('Menghubungi Google Calendar via GAS...');

    const fetchRes = await fetchEventsFromGoogleCalendar();
    if (!fetchRes.success || !fetchRes.events) {
      throw new Error(fetchRes.error || 'Gagal mengambil event dari Google Calendar');
    }

    const gcalEvents = fetchRes.events;
    if (onProgress) onProgress(`Memproses ${gcalEvents.length} event dari Google Calendar...`);

    // Ambil data WMS yang ada saat ini
    const currentWmsEvents = await getAgendaEvents();
    const wmsMapByGoogleId = new Map<string, AgendaEvent>();
    const wmsMapById = new Map<string, AgendaEvent>();

    for (const ev of currentWmsEvents) {
      if (ev.google_event_id) {
        wmsMapByGoogleId.set(ev.google_event_id, ev);
      }
      if (ev.id) {
        wmsMapById.set(ev.id, ev);
      }
    }

    let addedCount = 0;
    let updatedCount = 0;
    let deletedCount = 0;

    const normalizeTitle = (t: string) => (t || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const seenGoogleIdsInFetch = new Set<string>();

    for (const gEv of gcalEvents) {
      seenGoogleIdsInFetch.add(gEv.google_event_id);

      // 1. Cek apakah ada yang cocok berdasarkan wms_id tag di deskripsi
      let existing: AgendaEvent | undefined;
      if (gEv.wms_id && wmsMapById.has(gEv.wms_id)) {
        existing = wmsMapById.get(gEv.wms_id);
      } else if (wmsMapByGoogleId.has(gEv.google_event_id)) {
        existing = wmsMapByGoogleId.get(gEv.google_event_id);
      } else {
        // Fallback matching cerdas: Judul, tanggal mulai, dan jam mulai / status all-day (anti salah timpa agenda berbeda di jam berbeda)
        const gTitleNorm = normalizeTitle(gEv.title);
        existing = currentWmsEvents.find((wEv) => {
          const wTitleNorm = normalizeTitle(wEv.title);
          const isTitleMatch =
            wTitleNorm === gTitleNorm ||
            wTitleNorm.replace(/[^a-z0-9]/g, '') === gTitleNorm.replace(/[^a-z0-9]/g, '');
          const isDateMatch = wEv.start_date === gEv.start_date;
          const isTimeMatch = Boolean(wEv.is_all_day) === Boolean(gEv.is_all_day) &&
            (Boolean(wEv.is_all_day) || (wEv.start_time || '') === (gEv.start_time || ''));
          return isTitleMatch && isDateMatch && isTimeMatch;
        });
      }

      if (!existing) {
        // Event baru dari Google Calendar -> Tambahkan ke WMS
        const newEvent: Partial<AgendaEvent> = {
          id: gEv.wms_id || undefined,
          title: gEv.title || 'Agenda Google Calendar',
          description: gEv.description || '',
          start_date: gEv.start_date,
          end_date: gEv.end_date || gEv.start_date,
          start_time: gEv.start_time || '',
          end_time: gEv.end_time || '',
          is_all_day: gEv.is_all_day,
          category: gEv.category || 'umum',
          location: gEv.location || '',
          pic: gEv.pic || 'Google Calendar',
          google_event_id: gEv.google_event_id,
          source: 'google_calendar',
        };

        const saved = await saveAgendaEvent(newEvent);
        addedCount++;
        if (saved.id) wmsMapById.set(saved.id, saved);
        if (saved.google_event_id) wmsMapByGoogleId.set(saved.google_event_id, saved);
        currentWmsEvents.push(saved);
      } else {
        // Event sudah ada: Bandingkan dan selaraskan perubahan dari Google Calendar ke WMS
        let hasChanges = false;

        if (!existing.google_event_id || existing.google_event_id !== gEv.google_event_id) {
          existing.google_event_id = gEv.google_event_id;
          hasChanges = true;
        }

        // Jika judul diubah di Google Calendar
        if (gEv.title && gEv.title !== existing.title) {
          existing.title = gEv.title;
          hasChanges = true;
        }

        // Jika tanggal diubah di Google Calendar
        if (gEv.start_date && gEv.start_date !== existing.start_date) {
          existing.start_date = gEv.start_date;
          hasChanges = true;
        }
        const effectiveEnd = gEv.end_date || gEv.start_date;
        if (effectiveEnd && effectiveEnd !== (existing.end_date || existing.start_date)) {
          existing.end_date = effectiveEnd;
          hasChanges = true;
        }

        // Jika jam diubah di Google Calendar
        if (gEv.start_time !== undefined && gEv.start_time !== (existing.start_time || '')) {
          existing.start_time = gEv.start_time;
          hasChanges = true;
        }
        if (gEv.end_time !== undefined && gEv.end_time !== (existing.end_time || '')) {
          existing.end_time = gEv.end_time;
          hasChanges = true;
        }
        if (gEv.is_all_day !== undefined && gEv.is_all_day !== existing.is_all_day) {
          existing.is_all_day = gEv.is_all_day;
          hasChanges = true;
        }

        // Jika lokasi atau deskripsi diubah di Google Calendar
        if (gEv.location !== undefined && gEv.location !== (existing.location || '')) {
          existing.location = gEv.location;
          hasChanges = true;
        }
        if (gEv.description !== undefined && gEv.description !== (existing.description || '')) {
          existing.description = gEv.description;
          hasChanges = true;
        }
        if (gEv.pic && gEv.pic !== existing.pic) {
          existing.pic = gEv.pic;
          hasChanges = true;
        }
        if (gEv.category && gEv.category !== existing.category) {
          existing.category = gEv.category;
          hasChanges = true;
        }

        if (hasChanges) {
          const updated = await saveAgendaEvent(existing);
          updatedCount++;
          if (updated.id) wmsMapById.set(updated.id, updated);
          if (updated.google_event_id) wmsMapByGoogleId.set(updated.google_event_id, updated);
        }
      }
    }

    // 2. Deteksi event yang dihapus di Google Calendar dalam rentang pantau (60 hari lalu s/d 180 hari ke depan)
    const nowMs = Date.now();
    const minCheckDate = new Date(nowMs - (60 * 24 * 3600 * 1000)).toISOString().slice(0, 10);
    const maxCheckDate = new Date(nowMs + (180 * 24 * 3600 * 1000)).toISOString().slice(0, 10);

    for (const wEv of currentWmsEvents) {
      if (!wEv.google_event_id || !wEv.id) continue;
      if (wEv.start_date >= minCheckDate && wEv.start_date <= maxCheckDate) {
        if (!seenGoogleIdsInFetch.has(wEv.google_event_id)) {
          // Event ini telah dihapus di Google Calendar
          if (wEv.source === 'google_calendar') {
            await deleteAgendaEvent(wEv.id);
            deletedCount++;
          } else {
            // Jika asalnya dibuat di WMS, lepaskan tautan google_event_id
            wEv.google_event_id = undefined;
            await saveAgendaEvent(wEv);
            updatedCount++;
          }
        }
      }
    }

    // Tandai waktu terakhir sync
    try {
      localStorage.setItem(LAST_GCAL_SYNC_KEY, new Date().toISOString());
    } catch {}

    if (onProgress) onProgress(`Selesai! ${addedCount} baru, ${updatedCount} diselaraskan, ${deletedCount} dihapus.`);

    return {
      added: addedCount,
      updated: updatedCount,
      deleted: deletedCount,
      totalGcal: gcalEvents.length,
    };
  } finally {
    isReconcilingInProgress = false;
  }
}

