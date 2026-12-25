import { getSystemDocs, saveSystemDoc } from './supabase';
import { INDONESIAN_MONTHS } from '../utils/hrPayrollUtils';

export const HR_KASBON_DOC_ID = 'hr_karyawan_kasbon_v1';

export type KasbonSkema = 'full' | 'cicil';
export type KasbonInstallmentStatus = 'terjadwal' | 'terpotong' | 'lunas_tunai' | 'dibatalkan';
export type KasbonStatus = 'aktif' | 'lunas' | 'dibatalkan';

export interface KasbonInstallment {
  id: string;
  monthKey: string; // YYYY-MM (siklus payroll 26 bln lalu - 25 bln ini)
  amount: number;
  status: KasbonInstallmentStatus;
  paid_at?: string;
  note?: string;
}

export interface KasbonRecord {
  id: string;
  nik: string;
  nama: string;
  divisi?: string;
  tanggal_kasbon: string; // YYYY-MM-DD
  total_pinjaman: number;
  skema: KasbonSkema;
  tenor: number;
  mulai_periode: string; // YYYY-MM
  keterangan?: string;
  installments: KasbonInstallment[];
  status: KasbonStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PeriodKasbonEmployeeSummary {
  potonganPeriode: number;
  sisaSaldoTotal: number;
  details: Array<{
    kasbonId: string;
    keterangan: string;
    amount: number;
    installmentIndex: number;
    tenor: number;
    status: KasbonInstallmentStatus;
  }>;
}

// 60s SWR memory cache (hanya diakses pengguna berizin canViewHrSalary)
let kasbonCache: KasbonRecord[] | null = null;
let kasbonLastFetch = 0;
let kasbonInFlight: Promise<KasbonRecord[]> | null = null;

function safeParseJson<T>(raw?: string | null, fallback?: T): T {
  if (!raw) return fallback as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback as T;
  }
}

export function invalidateKasbonCache(): void {
  kasbonCache = null;
  kasbonLastFetch = 0;
}

export function addMonthsToMonthKey(startMonthKey: string, offsetMonths: number): string {
  const m = String(startMonthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return startMonthKey;
  const baseYear = Number(m[1]);
  const baseMonthIdx = Number(m[2]) - 1; // 0..11
  const d = new Date(baseYear, baseMonthIdx + offsetMonths, 1);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${mo}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey || '-';
  const idx = Number(m[2]) - 1;
  return `${INDONESIAN_MONTHS[idx] || m[2]} ${m[1]}`;
}

/**
 * Bagi nominal pinjaman menjadi jadwal cicilan per periode (YYYY-MM).
 * Sisa pembulatan diletakkan pada cicilan terakhir agar total persis 100% sama.
 */
export function generateKasbonInstallments(
  totalPinjaman: number,
  startMonthKey: string,
  tenor: number
): KasbonInstallment[] {
  const cleanTotal = Math.max(0, Math.round(Number(totalPinjaman) || 0));
  const cleanTenor = Math.max(1, Math.min(36, Math.round(Number(tenor) || 1)));
  if (cleanTotal === 0) return [];

  const baseAmount = Math.floor(cleanTotal / cleanTenor);
  const remainder = cleanTotal - baseAmount * cleanTenor;
  const list: KasbonInstallment[] = [];

  for (let i = 0; i < cleanTenor; i++) {
    const amount = i === cleanTenor - 1 ? baseAmount + remainder : baseAmount;
    list.push({
      id: `inst_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      monthKey: addMonthsToMonthKey(startMonthKey, i),
      amount,
      status: 'terjadwal',
    });
  }
  return list;
}

export function deriveKasbonStatus(record: Pick<KasbonRecord, 'status' | 'installments'>): KasbonStatus {
  if (record.status === 'dibatalkan') return 'dibatalkan';
  const activeInst = (record.installments || []).filter((i) => i.status !== 'dibatalkan');
  if (activeInst.length === 0) return 'lunas';
  const hasUnpaid = activeInst.some((i) => i.status === 'terjadwal');
  return hasUnpaid ? 'aktif' : 'lunas';
}

export function computeKasbonProgress(record: KasbonRecord): {
  totalTagihan: number;
  totalTerbayar: number;
  sisaSaldo: number;
  paidCount: number;
  totalCount: number;
  derivedStatus: KasbonStatus;
} {
  const activeInst = (record.installments || []).filter((i) => i.status !== 'dibatalkan');
  const totalTagihan = activeInst.reduce((s, i) => s + Math.round(Number(i.amount) || 0), 0);
  const paidInst = activeInst.filter((i) => i.status === 'terpotong' || i.status === 'lunas_tunai');
  const totalTerbayar = paidInst.reduce((s, i) => s + Math.round(Number(i.amount) || 0), 0);
  const sisaSaldo = Math.max(0, totalTagihan - totalTerbayar);
  const derivedStatus = deriveKasbonStatus(record);
  return {
    totalTagihan,
    totalTerbayar,
    sisaSaldo,
    paidCount: paidInst.length,
    totalCount: activeInst.length,
    derivedStatus,
  };
}

/**
 * Hitung potongan kasbon terjadwal/terpotong untuk 1 periode gaji (`monthKey`) per NIK.
 * - `terjadwal` dan `terpotong` pada `monthKey` dihitung masuk potongan gaji periode tersebut.
 * - `lunas_tunai` dan `dibatalkan` TIDAK memotong gaji.
 */
export function computePeriodKasbonDeductionsByNik(
  records: KasbonRecord[],
  monthKey: string
): Record<string, PeriodKasbonEmployeeSummary> {
  const map: Record<string, PeriodKasbonEmployeeSummary> = {};
  const ensure = (nikKey: string) => {
    if (!map[nikKey]) {
      map[nikKey] = { potonganPeriode: 0, sisaSaldoTotal: 0, details: [] };
    }
    return map[nikKey];
  };

  records.forEach((rec) => {
    if (rec.status === 'dibatalkan') return;
    const nikKey = String(rec.nik || '').trim().toUpperCase();
    if (!nikKey) return;

    const progress = computeKasbonProgress(rec);
    const activeInst = (rec.installments || []).filter((i) => i.status !== 'dibatalkan');
    const bucket = ensure(nikKey);
    bucket.sisaSaldoTotal += progress.sisaSaldo;

    activeInst.forEach((inst, idx) => {
      if (inst.monthKey !== monthKey) return;
      if (inst.status === 'terjadwal' || inst.status === 'terpotong') {
        const amt = Math.max(0, Math.round(Number(inst.amount) || 0));
        if (amt > 0) {
          bucket.potonganPeriode += amt;
          bucket.details.push({
            kasbonId: rec.id,
            keterangan: rec.keterangan || 'Kasbon Karyawan',
            amount: amt,
            installmentIndex: idx + 1,
            tenor: activeInst.length,
            status: inst.status,
          });
        }
      }
    });
  });

  return map;
}

function sortKasbonRecords(records: KasbonRecord[]): KasbonRecord[] {
  return [...records].sort((a, b) => {
    const cmpDate = (b.tanggal_kasbon || '').localeCompare(a.tanggal_kasbon || '');
    if (cmpDate !== 0) return cmpDate;
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
}

async function persistKasbonRecords(records: KasbonRecord[], updatedBy: string): Promise<KasbonRecord[]> {
  const sorted = sortKasbonRecords(records);
  const nowIso = new Date().toISOString();
  await saveSystemDoc({
    section_id: HR_KASBON_DOC_ID,
    content: JSON.stringify({ records: sorted }),
    updated_by: updatedBy,
    updated_at: nowIso,
  });
  kasbonCache = sorted;
  kasbonLastFetch = Date.now();
  return sorted;
}

export async function fetchKasbonRecords(forceRefresh = false): Promise<KasbonRecord[]> {
  if (!forceRefresh && kasbonCache && Date.now() - kasbonLastFetch < 60 * 1000) {
    return kasbonCache;
  }
  if (!forceRefresh && kasbonInFlight) {
    return kasbonInFlight;
  }

  const promise = (async () => {
    try {
      const docs = await getSystemDocs(HR_KASBON_DOC_ID, forceRefresh);
      const raw = docs?.[0]?.content;
      const parsed = safeParseJson<{ records?: KasbonRecord[] }>(raw, { records: [] });
      const list = Array.isArray(parsed?.records) ? parsed.records : [];
      const normalized = sortKasbonRecords(
        list.map((r) => ({
          ...r,
          status: deriveKasbonStatus(r),
        }))
      );
      kasbonCache = normalized;
      kasbonLastFetch = Date.now();
      return normalized;
    } catch (err) {
      console.warn('fetchKasbonRecords error:', err);
      return kasbonCache || [];
    } finally {
      kasbonInFlight = null;
    }
  })();

  kasbonInFlight = promise;
  return promise;
}

export async function saveKasbonRecord(
  input: Omit<KasbonRecord, 'id' | 'status' | 'created_at' | 'updated_at'> & { id?: string },
  updatedBy = 'HR'
): Promise<KasbonRecord[]> {
  const current = await fetchKasbonRecords(true);
  const nowIso = new Date().toISOString();
  const nikUpper = String(input.nik || '').trim().toUpperCase();
  const dateCompact = String(input.tanggal_kasbon || '').replace(/-/g, '') || '00000000';
  const isEdit = Boolean(input.id);

  const normalizedInstallments: KasbonInstallment[] = (input.installments || []).map((inst, idx) => ({
    ...inst,
    id: inst.id || `inst_${Date.now()}_${idx}`,
    amount: Math.max(0, Math.round(Number(inst.amount) || 0)),
  }));

  const totalPinjaman = normalizedInstallments
    .filter((i) => i.status !== 'dibatalkan')
    .reduce((s, i) => s + i.amount, 0);

  let nextList: KasbonRecord[];
  if (isEdit) {
    nextList = current.map((r) => {
      if (r.id !== input.id) return r;
      const updated: KasbonRecord = {
        ...r,
        nik: nikUpper,
        nama: input.nama.trim(),
        divisi: input.divisi,
        tanggal_kasbon: input.tanggal_kasbon,
        total_pinjaman: totalPinjaman || Math.max(0, Math.round(Number(input.total_pinjaman) || 0)),
        skema: input.skema,
        tenor: normalizedInstallments.filter((i) => i.status !== 'dibatalkan').length || 1,
        mulai_periode: normalizedInstallments[0]?.monthKey || input.mulai_periode,
        keterangan: input.keterangan?.trim() || undefined,
        installments: normalizedInstallments,
        updated_at: nowIso,
      };
      updated.status = deriveKasbonStatus(updated);
      return updated;
    });
  } else {
    const newRec: KasbonRecord = {
      id: `KSB-${dateCompact}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      nik: nikUpper,
      nama: input.nama.trim(),
      divisi: input.divisi,
      tanggal_kasbon: input.tanggal_kasbon,
      total_pinjaman: totalPinjaman || Math.max(0, Math.round(Number(input.total_pinjaman) || 0)),
      skema: input.skema,
      tenor: normalizedInstallments.filter((i) => i.status !== 'dibatalkan').length || 1,
      mulai_periode: normalizedInstallments[0]?.monthKey || input.mulai_periode,
      keterangan: input.keterangan?.trim() || undefined,
      installments: normalizedInstallments,
      status: 'aktif',
      created_by: input.created_by || updatedBy,
      created_at: nowIso,
      updated_at: nowIso,
    };
    newRec.status = deriveKasbonStatus(newRec);
    nextList = [newRec, ...current];
  }

  return persistKasbonRecords(nextList, updatedBy);
}

export async function updateKasbonInstallmentStatus(
  kasbonId: string,
  installmentId: string,
  nextStatus: KasbonInstallmentStatus,
  updatedBy = 'HR',
  note?: string
): Promise<KasbonRecord[]> {
  const current = await fetchKasbonRecords(true);
  const nowIso = new Date().toISOString();
  const nextList = current.map((r) => {
    if (r.id !== kasbonId) return r;
    const nextInst = r.installments.map((inst) => {
      if (inst.id !== installmentId) return inst;
      return {
        ...inst,
        status: nextStatus,
        paid_at: nextStatus === 'terpotong' || nextStatus === 'lunas_tunai' ? nowIso : undefined,
        note: note !== undefined ? note : inst.note,
      };
    });
    const updated: KasbonRecord = {
      ...r,
      installments: nextInst,
      updated_at: nowIso,
    };
    updated.status = deriveKasbonStatus(updated);
    return updated;
  });
  return persistKasbonRecords(nextList, updatedBy);
}

export async function settleRemainingKasbonCash(
  kasbonId: string,
  updatedBy = 'HR'
): Promise<KasbonRecord[]> {
  const current = await fetchKasbonRecords(true);
  const nowIso = new Date().toISOString();
  const nextList = current.map((r) => {
    if (r.id !== kasbonId) return r;
    const nextInst = r.installments.map((inst) =>
      inst.status === 'terjadwal'
        ? { ...inst, status: 'lunas_tunai' as KasbonInstallmentStatus, paid_at: nowIso, note: 'Pelunasan tunai' }
        : inst
    );
    const updated: KasbonRecord = {
      ...r,
      installments: nextInst,
      status: 'lunas',
      updated_at: nowIso,
    };
    return updated;
  });
  return persistKasbonRecords(nextList, updatedBy);
}

/**
 * Otomatis tandai cicilan kasbon periode `monthKey` menjadi `terpotong` saat HR klik Publish Slip Gaji.
 */
export async function markPeriodKasbonDeductedForNiks(
  monthKey: string,
  niks: string[],
  updatedBy = 'HR'
): Promise<KasbonRecord[] | null> {
  if (!monthKey || niks.length === 0) return null;
  const nikSet = new Set(niks.map((n) => String(n || '').trim().toUpperCase()));
  const current = await fetchKasbonRecords(false);
  let changed = false;
  const nowIso = new Date().toISOString();

  const nextList = current.map((r) => {
    if (r.status === 'dibatalkan' || !nikSet.has(r.nik.toUpperCase())) return r;
    let recChanged = false;
    const nextInst = r.installments.map((inst) => {
      if (inst.monthKey === monthKey && inst.status === 'terjadwal') {
        recChanged = true;
        changed = true;
        return { ...inst, status: 'terpotong' as KasbonInstallmentStatus, paid_at: nowIso };
      }
      return inst;
    });
    if (!recChanged) return r;
    const updated: KasbonRecord = { ...r, installments: nextInst, updated_at: nowIso };
    updated.status = deriveKasbonStatus(updated);
    return updated;
  });

  if (!changed) return null;
  return persistKasbonRecords(nextList, updatedBy);
}

export async function deleteKasbonRecord(kasbonId: string, updatedBy = 'HR'): Promise<KasbonRecord[]> {
  const current = await fetchKasbonRecords(true);
  const nextList = current.filter((r) => r.id !== kasbonId);
  return persistKasbonRecords(nextList, updatedBy);
}
