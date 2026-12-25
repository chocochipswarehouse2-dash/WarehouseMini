import { getSystemDocs, saveSystemDoc } from './supabase';
import type { KaryawanRecord } from '../types';

export const HR_SALARY_HISTORY_DOC_ID = 'hr_karyawan_salary_history_v1';

export type SalaryAdjustmentCategory =
  | 'Gaji Awal'
  | 'Kenaikan Berkala'
  | 'Promosi'
  | 'Penyesuaian UMR'
  | 'Koreksi';

export const SALARY_ADJUSTMENT_CATEGORIES: SalaryAdjustmentCategory[] = [
  'Kenaikan Berkala',
  'Promosi',
  'Penyesuaian UMR',
  'Gaji Awal',
  'Koreksi',
];

export interface SalaryHistoryEntry {
  id: string;
  nik: string;
  effective_date: string; // YYYY-MM-DD
  gaji_pokok: number;
  tunjangan: number;
  rate_lembur: number;
  gaji_pokok_prev?: number;
  tunjangan_prev?: number;
  rate_lembur_prev?: number;
  kategori: SalaryAdjustmentCategory;
  catatan?: string;
  updated_by: string;
  created_at: string;
}

export type SalaryHistoryMap = Record<string, SalaryHistoryEntry[]>;

// 60s SWR memory cache (hanya diakses pengguna berizin canViewHrSalary)
let salaryHistoryCache: SalaryHistoryMap | null = null;
let salaryHistoryLastFetch = 0;
let salaryHistoryInFlight: Promise<SalaryHistoryMap> | null = null;

function safeParseJson<T>(raw?: string | null, fallback?: T): T {
  if (!raw) return fallback as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback as T;
  }
}

export function invalidateSalaryHistoryCache(): void {
  salaryHistoryCache = null;
  salaryHistoryLastFetch = 0;
}

function sortHistoryDesc(entries: SalaryHistoryEntry[]): SalaryHistoryEntry[] {
  return [...entries].sort((a, b) => {
    const cmpDate = (b.effective_date || '').localeCompare(a.effective_date || '');
    if (cmpDate !== 0) return cmpDate;
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
}

/**
 * Ambil seluruh riwayat gaji permanen karyawan (key: NIK uppercase) dari Supabase wms_system_docs.
 * HANYA dipanggil oleh role berizin `canViewHrSalary`.
 */
export async function fetchSalaryHistoryMap(forceRefresh = false): Promise<SalaryHistoryMap> {
  if (!forceRefresh && salaryHistoryCache && Date.now() - salaryHistoryLastFetch < 60 * 1000) {
    return salaryHistoryCache;
  }
  if (!forceRefresh && salaryHistoryInFlight) {
    return salaryHistoryInFlight;
  }

  const promise = (async () => {
    try {
      const docs = await getSystemDocs(HR_SALARY_HISTORY_DOC_ID, forceRefresh);
      const raw = docs?.[0]?.content;
      const parsed = safeParseJson<{ byNik?: SalaryHistoryMap }>(raw, { byNik: {} });
      const rawMap = parsed?.byNik && typeof parsed.byNik === 'object' ? parsed.byNik : {};
      const normalized: SalaryHistoryMap = {};
      Object.entries(rawMap).forEach(([k, list]) => {
        const nikKey = String(k || '').trim().toUpperCase();
        if (!nikKey || !Array.isArray(list)) return;
        normalized[nikKey] = sortHistoryDesc(list);
      });
      salaryHistoryCache = normalized;
      salaryHistoryLastFetch = Date.now();
      return normalized;
    } catch (err) {
      console.warn('fetchSalaryHistoryMap error:', err);
      return salaryHistoryCache || {};
    } finally {
      salaryHistoryInFlight = null;
    }
  })();

  salaryHistoryInFlight = promise;
  return promise;
}

/**
 * Tambah 1 catatan riwayat gaji / adjustment permanen untuk seorang karyawan.
 */
export async function addSalaryHistoryEntry(
  input: Omit<SalaryHistoryEntry, 'id' | 'created_at'>,
  updatedBy = 'HR'
): Promise<SalaryHistoryMap> {
  const nikKey = String(input.nik || '').trim().toUpperCase();
  if (!nikKey) return salaryHistoryCache || {};

  const current = await fetchSalaryHistoryMap(true);
  const existingList = current[nikKey] || [];
  const nowIso = new Date().toISOString();

  const newEntry: SalaryHistoryEntry = {
    ...input,
    nik: nikKey,
    id: `sal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    gaji_pokok: Math.max(0, Math.round(Number(input.gaji_pokok) || 0)),
    tunjangan: Math.max(0, Math.round(Number(input.tunjangan) || 0)),
    rate_lembur: Math.max(0, Math.round(Number(input.rate_lembur) || 0)),
    updated_by: input.updated_by || updatedBy,
    created_at: nowIso,
  };

  const next: SalaryHistoryMap = {
    ...current,
    [nikKey]: sortHistoryDesc([newEntry, ...existingList]),
  };

  await saveSystemDoc({
    section_id: HR_SALARY_HISTORY_DOC_ID,
    content: JSON.stringify({ byNik: next }),
    updated_by: updatedBy,
    updated_at: nowIso,
  });

  salaryHistoryCache = next;
  salaryHistoryLastFetch = Date.now();
  return next;
}

/**
 * Hapus 1 entri riwayat gaji berdasarkan ID.
 */
export async function deleteSalaryHistoryEntry(
  nik: string,
  entryId: string,
  updatedBy = 'HR'
): Promise<SalaryHistoryMap> {
  const nikKey = String(nik || '').trim().toUpperCase();
  if (!nikKey || !entryId) return salaryHistoryCache || {};

  const current = await fetchSalaryHistoryMap(true);
  const filtered = (current[nikKey] || []).filter((e) => e.id !== entryId);
  const next: SalaryHistoryMap = { ...current };
  if (filtered.length > 0) {
    next[nikKey] = sortHistoryDesc(filtered);
  } else {
    delete next[nikKey];
  }

  const nowIso = new Date().toISOString();
  await saveSystemDoc({
    section_id: HR_SALARY_HISTORY_DOC_ID,
    content: JSON.stringify({ byNik: next }),
    updated_by: updatedBy,
    updated_at: nowIso,
  });

  salaryHistoryCache = next;
  salaryHistoryLastFetch = Date.now();
  return next;
}

/**
 * Resolusi tarif gaji efektif untuk 1 periode payroll (aturan: di tengah siklus hitung FULL).
 * - Cari entri terbaru dengan `effective_date <= periodEndDate`.
 * - Jika belum ada entri `<= periodEndDate` tapi ada entri di masa depan yang mencatat `*_prev`,
 *   gunakan nilai `*_prev` dari entri masa depan paling awal agar rekap bulan lalu tetap memakai tarif lama.
 * - Jika tidak ada riwayat sama sekali, gunakan nilai master `karyawan`.
 */
export function resolveEffectiveSalaryForPeriod(
  karyawan: KaryawanRecord,
  historyEntries: SalaryHistoryEntry[] | undefined,
  periodEndDate: string
): {
  gaji_pokok: number;
  tunjangan: number;
  rate_lembur: number;
  appliedEntry?: SalaryHistoryEntry;
} {
  const fallback = {
    gaji_pokok: Number(karyawan.gaji_pokok) || 0,
    tunjangan: Number(karyawan.tunjangan) || 0,
    rate_lembur: Number(karyawan.rate_lembur) || 10000,
  };

  if (!historyEntries || historyEntries.length === 0 || !periodEndDate) {
    return fallback;
  }

  const sortedDesc = sortHistoryDesc(historyEntries);
  const applicable = sortedDesc.find((e) => e.effective_date && e.effective_date <= periodEndDate);
  if (applicable) {
    return {
      gaji_pokok: applicable.gaji_pokok,
      tunjangan: applicable.tunjangan,
      rate_lembur: applicable.rate_lembur,
      appliedEntry: applicable,
    };
  }

  // Semua entri berada setelah periodEndDate -> cek nilai sebelum kenaikan pertama (prev)
  const earliestFuture = sortedDesc[sortedDesc.length - 1];
  if (earliestFuture && earliestFuture.gaji_pokok_prev !== undefined) {
    return {
      gaji_pokok: earliestFuture.gaji_pokok_prev,
      tunjangan: earliestFuture.tunjangan_prev ?? fallback.tunjangan,
      rate_lembur: earliestFuture.rate_lembur_prev ?? fallback.rate_lembur,
    };
  }

  return fallback;
}
