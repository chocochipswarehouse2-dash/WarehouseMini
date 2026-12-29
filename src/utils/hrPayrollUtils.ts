import * as XLSX from 'xlsx';
import {
  KaryawanRecord,
  PresensiRecord,
  RosterShiftRecord,
  LemburRecord,
  PerijinanCutiRecord,
  IzinPulangAwalRecord,
} from '../types';
import { buildDetailedHrReport, getDatesInRange, SummaryKaryawanRow } from './hrExportUtils';
import { calculateKpiAbsensiBatch } from './kpiCalculator';
import {
  formatMinutesToHHMM,
  getIntervalsOverlapMinutes,
  isBreakOvertimeDescription,
  isEligibleBreakOvertimeInterval,
  normalizeTimeToHHMM,
  resolveWorkShiftWindow,
  toNormalizedTimeInterval,
} from './hrValidationUtils';

/**
 * Siklus periode administrasi & penggajian karyawan WMS:
 * - Cut-off bulanan: Tanggal 26 bulan sebelumnya s/d Tanggal 25 bulan berjalan.
 *   Contoh: 26 Oktober – 25 November = Periode Bulan November.
 * - Jadwal Shift (Roster): TETAP mulai Tanggal 1 s/d Akhir Bulan kalender.
 */
export const PAYROLL_CUTOFF_START_DAY = 26;
export const PAYROLL_CUTOFF_END_DAY = 25;
/** Pembagi standar prorata potongan tidak masuk kerja: 26 hari kerja/bulan (N/26 × Gaji Pokok) */
export const PAYROLL_PRORATE_DIVISOR_DAYS = 26;

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const INDONESIAN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export interface HrPayrollPeriod {
  /** Format YYYY-MM, contoh: '2026-11' untuk periode November 2026 */
  monthKey: string;
  year: number;
  /** 1-12 (1 = Januari, 11 = November, 12 = Desember) */
  month: number;
  /** Contoh: 'November 2026' */
  label: string;
  /** YYYY-MM-DD (tanggal 26 bulan sebelumnya, contoh: '2026-10-26') */
  startDate: string;
  /** YYYY-MM-DD (tanggal 25 bulan berjalan, contoh: '2026-11-25') */
  endDate: string;
  /** Contoh: '26 Okt 2026 – 25 Nov 2026' */
  rangeLabel: string;
  /** Contoh: '26 Okt – 25 Nov 2026' */
  shortRangeLabel: string;
}

export interface HrShiftCalendarPeriod {
  /** Format YYYY-MM, contoh: '2026-11' */
  monthKey: string;
  year: number;
  /** 1-12 */
  month: number;
  /** Contoh: 'November 2026' */
  label: string;
  /** YYYY-MM-DD (selalu tanggal 01) */
  startDate: string;
  /** YYYY-MM-DD (selalu akhir bulan 28/29/30/31) */
  endDate: string;
  totalDays: number;
}

export type BolosDeductionMode = 'proporsional' | 'nominal' | 'tanpa_potongan';
export type PayrollPeriodStatus = 'future' | 'ongoing' | 'completed';
export type PayrollCalculationMode = 'accrued' | 'projected' | 'final';

export interface PayrollAbsenceDetailItem {
  tanggal: string;
  shiftJadwal: string;
  tipe: 'TIDAK_ABSEN_PULANG' | 'TIDAK_HADIR' | 'CUTI' | 'IZIN' | 'SAKIT';
  statusLabel: string;
  alasan: string;
  jamMasuk?: string;
  jamPulang?: string;
  presensiId?: string | number;
  rosterId?: string | number;
  potonganNominal: number;
  dibayarGajiHarian: boolean;
}

export interface PayrollLateDetailItem {
  tanggal: string;
  shiftJadwal: string;
  jamMasuk: string;
  menitTerlambat: number;
  akumulasiMenit: number;
  melewatiToleransi: boolean;
  potonganNominal: number;
  keterangan: string;
}

export type PayrollAuditWarningType =
  | 'CUTI_CONFLICT'
  | 'LEMBUR_DUPLICATE'
  | 'LEMBUR_NOMINAL_MISMATCH'
  | 'LEMBUR_OVERLAP_WORK'
  | 'LEMBUR_ON_CUTI'
  | 'PRESENSI_TIME_MISMATCH'
  | 'MISSING_JOIN_DATE';

export interface PayrollAuditWarning {
  id: string;
  type: PayrollAuditWarningType;
  severity: 'error' | 'warning';
  tanggal: string;
  title: string;
  detail: string;
  presensiId?: string | number;
  rosterId?: string | number;
  lemburId?: string | number;
  cutiId?: string | number;
  cutiSubtype?: 'Cuti' | 'Izin' | 'Sakit';
  cutiAlasan?: string;
  recoveredJamMasuk?: string;
  isSyntheticPresensi?: boolean;
}

export interface MonthlyPayrollConfig {
  /** Cara menghitung potongan tidak hadir (tanpa absen & cuti/izin/sakit): proporsional gaji pokok / hari kerja, nominal tetap, atau tanpa potongan */
  potonganBolosMode?: BolosDeductionMode;
  /** Nominal potongan per hari tidak hadir jika potonganBolosMode === 'nominal' */
  potonganBolosNominal?: number;
  /** Potongan denda tetap untuk absen datang tapi TIDAK absen pulang (tetap dibayar gaji hari itu; default Rp 10.000) */
  potonganTidakAbsenPulangNominal?: number;
  /** Apakah Cuti, Izin, dan Sakit tidak dibayar gaji (potong upah harian; default true) */
  potongGajiCutiIzinSakit?: boolean;
  /** Toleransi akumulasi keterlambatan dalam 1 periode bulan dalam menit (default 30 menit) */
  toleransiTerlambatMenit?: number;
  /** Nominal potongan per hari terlambat setelah akumulasi > toleransi 30 menit (default Rp 5.000) */
  potonganTerlambatPerKejadian?: number;
  /** Jika true, saldo_kasbon karyawan otomatis diperhitungkan sebagai potongan kasbon bulan ini */
  sertakanPotonganKasbon?: boolean;
  /** Pembagi hari kerja standar untuk prorate potongan tidak masuk kerja (default tetap 26 hari -> N/26 × Gaji Pokok) */
  defaultWorkingDaysDivisor?: number;
  /** Mode kalkulasi saat periode belum selesai: 'accrued' (akrual s/d hari ini, default) atau 'projected' (simulasi penuh akhir periode) */
  ongoingPayrollMode?: 'accrued' | 'projected';
}

export interface EmployeeMonthlyPayrollRow {
  no: number;
  nik: string;
  nama: string;
  divisi: string;
  jabatan: string;
  payrollMonthKey: string;
  payrollPeriodLabel: string;
  startDate: string;
  endDate: string;
  /** Tanggal bergabung karyawan (YYYY-MM-DD) jika diisi di Master Karyawan */
  tglBergabung?: string;
  /** True jika karyawan bergabung di tengah periode (tgl_bergabung > startDate) sehingga gaji diprorata */
  isProrataKaryawanBaru: boolean;
  /** Total hari kerja standar 1 periode penuh (sebagai pembagi prorata & upah harian) */
  totalHariKerjaPeriodePenuh: number;
  /** Jumlah hari kalender sebelum tanggal join dalam periode ini (status: Belum Bergabung / Pra-Join) */
  totalHariBelumBergabung: number;
  /** Rentang tanggal Pra-Join dalam periode ini, mis. "26 Okt 2026 – 10 Nov 2026 (16 hari)" */
  praJoinLabel?: string;
  /** Gaji pokok & tunjangan penuh per bulan (sebelum prorata karyawan baru) */
  gajiPokokBulanan: number;
  tunjanganBulanan: number;
  totalJadwalKerja: number;
  /** Hari dengan absen masuk & pulang lengkap */
  totalHadir: number;
  /** Total hari yang tetap dibayar gaji (Hadir lengkap + Datang tapi lupa absen pulang) */
  totalHariDibayar: number;
  /** Jumlah kejadian datang tapi tidak absen pulang (denda Rp 10.000/kejadian, tetap dibayar gaji) */
  totalTidakAbsenPulang: number;
  /** Jumlah hari tidak hadir tanpa absen (kecuali libur) — dipotong upah harian */
  totalTidakHadirTanpaAbsen: number;
  totalTerlambat: number;
  totalMenitTerlambat: number;
  toleransiTerlambatMenit: number;
  totalHariTerlambatDipotong: number;
  totalHariCuti: number;
  totalHariSakit: number;
  totalHariIzin: number;
  totalHariCutiIzinSakit: number;
  /** Total gabungan hari bermasalah untuk kompatibilitas */
  totalHariBolos: number;
  totalBolosTidakAbsenPulang: number;
  totalBolosTidakAbsenDatang: number;
  totalJamLembur: number;
  nilaiKpi: number;
  gradeKpi: string;
  gajiPokok: number;
  tunjangan: number;
  rateLembur: number;
  uangLembur: number;
  upahHarian: number;
  /** Denda absen datang tapi tidak absen pulang (Rp 10.000/kejadian, tetap dibayar gaji) */
  potonganTidakAbsenPulang: number;
  /** Potongan hari tidak hadir tanpa absen (upah harian) */
  potonganTidakHadir: number;
  /** Potongan hari Cuti / Izin / Sakit yang tidak dibayar gaji (upah harian) */
  potonganCutiIzinSakit: number;
  /** Total gabungan potongan ketidakhadiran & denda tak absen pulang */
  potonganBolos: number;
  /** Potongan terlambat setelah akumulasi melewati 30 menit (Rp 5.000/hari) */
  potonganTerlambat: number;
  potonganKasbon: number;
  /** Jadwal potongan kasbon penuh bulan ini (tetap tercatat meski di mode akrual potonganKasbon = 0) */
  scheduledKasbonBulanan: number;
  saldoKasbon: number;
  sedangBekerjaHariIni: boolean;
  jamMasukHariIni?: string;
  totalPendapatanKotor: number;
  totalPotongan: number;
  gajiBersih: number;
  detailTidakHadirItems: PayrollAbsenceDetailItem[];
  detailTerlambatItems: PayrollLateDetailItem[];
  /** Peringatan evaluasi & double-check otomatis lintas tabel (0 byte egress tambahan) */
  auditWarnings: PayrollAuditWarning[];
  summaryRow: SummaryKaryawanRow;
}

export interface MonthlyPayrollSummaryTotals {
  totalKaryawan: number;
  totalJadwalKerja: number;
  totalHadir: number;
  totalHariDibayar: number;
  totalTidakAbsenPulang: number;
  totalTidakHadirTanpaAbsen: number;
  totalTerlambat: number;
  totalHariTerlambatDipotong: number;
  totalHariCuti: number;
  totalHariCutiIzinSakit: number;
  totalHariBolos: number;
  totalJamLembur: number;
  totalGajiPokok: number;
  totalTunjangan: number;
  totalUangLembur: number;
  totalPotonganTidakAbsenPulang: number;
  totalPotonganTidakHadir: number;
  totalPotonganCutiIzinSakit: number;
  totalPotonganBolos: number;
  totalPotonganTerlambat: number;
  totalPotonganKasbon: number;
  totalPotongan: number;
  totalPendapatanKotor: number;
  totalGajiBersih: number;
  totalAuditWarnings: number;
  totalEmployeesWithAuditWarnings: number;
}

export interface MonthlyPayrollResult {
  period: HrPayrollPeriod;
  periodStatus: PayrollPeriodStatus;
  calculationMode: PayrollCalculationMode;
  todayDate: string;
  effectiveEvalEndDate: string;
  elapsedCalendarDays: number;
  totalCalendarDays: number;
  totalSedangBekerjaHariIni: number;
  /** Referensi kalender jadwal shift (tetap tgl 1 s/d akhir bulan) yang mencakup periode 26–25 ini */
  shiftCalendarMonths: {
    previousMonth: HrShiftCalendarPeriod;
    currentMonth: HrShiftCalendarPeriod;
  };
  config: Required<MonthlyPayrollConfig>;
  rows: EmployeeMonthlyPayrollRow[];
  totals: MonthlyPayrollSummaryTotals;
}

/**
 * Format Date lokal ke YYYY-MM-DD (aman untuk zona waktu WIB/WITA/WIT tanpa geser hari UTC)
 */
export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIndonesianShortDate(isoDate: string): string {
  const parts = (isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const [y, m, d] = parts;
  const monthShort = INDONESIAN_MONTHS_SHORT[m - 1] || String(m);
  return `${d} ${monthShort} ${y}`;
}

/**
 * Menghasilkan periode administrasi & gaji untuk bulan target (YYYY, 1..12):
 * Tanggal 26 bulan sebelumnya s/d Tanggal 25 bulan berjalan.
 * Contoh: getPayrollPeriodForMonth(2026, 11) => 2026-10-26 s/d 2026-11-25 (November 2026).
 */
export function getPayrollPeriodForMonth(year: number, month1Based: number): HrPayrollPeriod {
  const normalizedDate = new Date(year, month1Based - 1, 1);
  const targetYear = normalizedDate.getFullYear();
  const targetMonth = normalizedDate.getMonth() + 1; // 1..12

  const prevMonthDate = new Date(targetYear, targetMonth - 2, PAYROLL_CUTOFF_START_DAY);
  const currentCutoffDate = new Date(targetYear, targetMonth - 1, PAYROLL_CUTOFF_END_DAY);

  const startDate = formatLocalIsoDate(prevMonthDate);
  const endDate = formatLocalIsoDate(currentCutoffDate);
  const monthKey = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
  const label = `${INDONESIAN_MONTHS[targetMonth - 1]} ${targetYear}`;

  const prevShort = INDONESIAN_MONTHS_SHORT[prevMonthDate.getMonth()];
  const currShort = INDONESIAN_MONTHS_SHORT[currentCutoffDate.getMonth()];
  const prevYear = prevMonthDate.getFullYear();
  const currYear = currentCutoffDate.getFullYear();

  const rangeLabel = `${PAYROLL_CUTOFF_START_DAY} ${prevShort} ${prevYear} – ${PAYROLL_CUTOFF_END_DAY} ${currShort} ${currYear}`;
  const shortRangeLabel =
    prevYear === currYear
      ? `${PAYROLL_CUTOFF_START_DAY} ${prevShort} – ${PAYROLL_CUTOFF_END_DAY} ${currShort} ${currYear}`
      : rangeLabel;

  return {
    monthKey,
    year: targetYear,
    month: targetMonth,
    label,
    startDate,
    endDate,
    rangeLabel,
    shortRangeLabel,
  };
}

/**
 * Parse monthKey ('YYYY-MM') menjadi HrPayrollPeriod (26 bulan lalu s/d 25 bulan target).
 */
export function getPayrollPeriodByMonthKey(monthKey?: string | null): HrPayrollPeriod {
  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey.trim())) {
    const [y, m] = monthKey.trim().split('-').map(Number);
    if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
      return getPayrollPeriodForMonth(y, m);
    }
  }
  return getActivePayrollPeriod();
}

/**
 * Menentukan bulan periode administrasi/gaji (YYYY-MM) dari tanggal tertentu:
 * - Tgl 1..25 => masuk periode bulan berjalan.
 * - Tgl 26..31 => masuk periode bulan BERIKUTNYA.
 * Contoh: 26 Oktober 2026 => '2026-11' (November 2026); 25 November 2026 => '2026-11'; 26 November 2026 => '2026-12'.
 */
export function getActivePayrollMonthKey(referenceDate: Date = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth(); // 0..11
  const d = referenceDate.getDate();

  const target = d >= PAYROLL_CUTOFF_START_DAY ? new Date(y, m + 1, 1) : new Date(y, m, 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
}

export function getPayrollMonthKeyForDate(isoDate: string): string {
  const parts = (isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return getActivePayrollMonthKey();
  }
  const [y, m, d] = parts;
  return getActivePayrollMonthKey(new Date(y, m - 1, d));
}

export function getActivePayrollPeriod(referenceDate: Date = new Date()): HrPayrollPeriod {
  return getPayrollPeriodByMonthKey(getActivePayrollMonthKey(referenceDate));
}

export function getPreviousPayrollPeriod(reference: Date | string = new Date()): HrPayrollPeriod {
  const basePeriod =
    typeof reference === 'string'
      ? getPayrollPeriodByMonthKey(reference)
      : getActivePayrollPeriod(reference);
  return getPayrollPeriodForMonth(basePeriod.year, basePeriod.month - 1);
}

/**
 * Mencocokkan rentang tanggal kustom (startDate..endDate) dengan siklus payroll 26–25.
 * Mengembalikan HrPayrollPeriod jika cocok tepat (26 bulan lalu s/d 25 bulan berjalan), atau null jika rentang kustom.
 */
export function detectMatchingPayrollPeriod(
  startDate: string,
  endDate: string
): HrPayrollPeriod | null {
  if (!startDate || !endDate) return null;
  const parts = endDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [endY, endM, endD] = parts;
  if (endD !== PAYROLL_CUTOFF_END_DAY) return null;
  const candidate = getPayrollPeriodForMonth(endY, endM);
  return candidate.startDate === startDate && candidate.endDate === endDate ? candidate : null;
}

/**
 * Kalender Jadwal Shift (Roster): TETAP mulai tanggal 1 sampai akhir bulan (28/29/30/31).
 */
export function getShiftCalendarPeriodForMonth(
  year: number,
  month1Based: number
): HrShiftCalendarPeriod {
  const normalized = new Date(year, month1Based - 1, 1);
  const y = normalized.getFullYear();
  const m = normalized.getMonth() + 1;
  const totalDays = new Date(y, m, 0).getDate();
  const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const endDate = `${y}-${String(m).padStart(2, '0')}-${String(totalDays).padStart(2, '0')}`;
  return {
    monthKey: `${y}-${String(m).padStart(2, '0')}`,
    year: y,
    month: m,
    label: `${INDONESIAN_MONTHS[m - 1]} ${y}`,
    startDate,
    endDate,
    totalDays,
  };
}

export function getShiftCalendarPeriodByMonthKey(monthKey?: string | null): HrShiftCalendarPeriod {
  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey.trim())) {
    const [y, m] = monthKey.trim().split('-').map(Number);
    if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
      return getShiftCalendarPeriodForMonth(y, m);
    }
  }
  const now = new Date();
  return getShiftCalendarPeriodForMonth(now.getFullYear(), now.getMonth() + 1);
}

function parsePayrollTimeToMinutes(tStr?: string | null): number | null {
  if (!tStr) return null;
  const clean = tStr.replace(/\./g, ':').trim();
  const parts = clean.split(':');
  if (parts.length < 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function resolveScheduledStartMinutes(
  rosterRec?: RosterShiftRecord | null,
  presensiRec?: PresensiRecord | null
): number {
  const rShift = (rosterRec?.shift || '').trim().toLowerCase();
  const hasActiveRoster = Boolean(
    rosterRec &&
      !rShift.includes('libur') &&
      rShift !== 'off' &&
      !rShift.includes('(off)') &&
      !classifyLeaveSubtype(rShift)
  );
  const rosterStart = hasActiveRoster ? parsePayrollTimeToMinutes(rosterRec?.jam_masuk) : null;
  if (rosterStart !== null && rosterStart > 0) return rosterStart;
  const shiftRaw = (
    (hasActiveRoster ? rosterRec?.shift : '') ||
    presensiRec?.shift ||
    ''
  ).toLowerCase();
  if (shiftRaw.includes('3b') || shiftRaw.includes('s3b')) return 11 * 60;
  if (shiftRaw.includes('3a') || shiftRaw.includes('s3a') || shiftRaw.includes('shift 3') || shiftRaw.trim() === '3' || shiftRaw.includes('s3')) {
    return 12 * 60;
  }
  if (shiftRaw.includes('shift 2') || shiftRaw.trim() === '2' || shiftRaw.includes('s2')) return 9 * 60;
  return 8 * 60;
}

function extractOrComputeLateMinutes(
  p: PresensiRecord,
  r?: RosterShiftRecord | null
): number {
  const act = parsePayrollTimeToMinutes(p.jam_masuk);
  if (act !== null) {
    const sched = resolveScheduledStartMinutes(r, p);
    const diff = act - sched;
    // Toleransi kedatangan 15 menit terhadap jadwal Roster aktual (jangan terpicu status 'Terlambat' lama dari shift salah)
    if (diff > 15) {
      return diff;
    }
    return 0;
  }
  const note = p.catatan || '';
  const match = note.match(/Terlambat\s+(\d+)\s*mnt/i);
  if (match && match[1]) {
    const parsed = parseInt(match[1], 10) || 0;
    return parsed > 15 ? parsed : 0;
  }
  return 0;
}

function classifyLeaveSubtype(rawText: string): 'CUTI' | 'SAKIT' | 'IZIN' | null {
  const s = rawText.trim().toLowerCase();
  if (!s) return null;
  if (s.includes('sakit') || s === 'skt') return 'SAKIT';
  if (s.includes('cuti') || s === 'cti') return 'CUTI';
  if (s.includes('izin') || s.includes('ijin') || s === 'ijn') return 'IZIN';
  return null;
}

/**
 * Fungsi utama kalkulasi gaji bulanan karyawan dengan siklus periode 26 bulan sebelumnya s/d 25 bulan berjalan.
 * Aturan potongan:
 * 1) Datang tapi tidak absen pulang -> denda Rp 10.000/kejadian, tetap dibayar gaji harian.
 * 2) Tidak ada absen (kecuali Libur/Off) -> potong gaji prorate 26 hari (N/26 × Gaji Pokok) + rincian tanggal.
 * 3) Cuti / Izin / Sakit -> tidak dibayar gaji (prorate 26 hari: N/26 × Gaji Pokok) + rincian tanggal.
 * 4) Terlambat -> toleransi akumulasi 30 menit/periode; keterlambatan setelah >30 menit kena Rp 5.000/hari.
 * 5) Lembur -> sisa >= 30 menit dibulatkan menjadi +1 jam, di bawah 30 menit dihitung 0 jam.
 */
export function calculateMonthlyPayroll({
  monthKey,
  startDateOverride,
  endDateOverride,
  todayOverride,
  karyawanList,
  presensiList,
  rosterList,
  lemburList,
  cutiList,
  izinPulangAwalList = [],
  kasbonByNik,
  config = {},
}: {
  /** Target bulan gaji dalam format 'YYYY-MM', contoh: '2026-11' (26 Okt – 25 Nov 2026) */
  monthKey: string;
  /** Opsional: override tanggal mulai jika sedang mengecek rentang kustom */
  startDateOverride?: string;
  /** Opsional: override tanggal selesai jika sedang mengecek rentang kustom */
  endDateOverride?: string;
  /** Opsional: override tanggal hari ini (YYYY-MM-DD) untuk pengujian deterministik */
  todayOverride?: string;
  karyawanList: KaryawanRecord[];
  presensiList: PresensiRecord[];
  rosterList: RosterShiftRecord[];
  lemburList: LemburRecord[];
  cutiList: PerijinanCutiRecord[];
  izinPulangAwalList?: IzinPulangAwalRecord[];
  /** Opsional: jadwal potongan kasbon terstruktur per NIK untuk periode ini */
  kasbonByNik?: Record<string, { potonganPeriode: number; sisaSaldoTotal: number }>;
  config?: MonthlyPayrollConfig;
}): MonthlyPayrollResult {
  const basePeriod = getPayrollPeriodByMonthKey(monthKey);
  const effectiveStartDate = startDateOverride || basePeriod.startDate;
  const effectiveEndDate = endDateOverride || basePeriod.endDate;

  const isExactCycle =
    effectiveStartDate === basePeriod.startDate && effectiveEndDate === basePeriod.endDate;

  const period: HrPayrollPeriod = isExactCycle
    ? basePeriod
    : {
        ...basePeriod,
        startDate: effectiveStartDate,
        endDate: effectiveEndDate,
        rangeLabel: `${formatIndonesianShortDate(effectiveStartDate)} – ${formatIndonesianShortDate(effectiveEndDate)}`,
        shortRangeLabel: `${formatIndonesianShortDate(effectiveStartDate)} – ${formatIndonesianShortDate(effectiveEndDate)}`,
      };

  const shiftCalendarMonths = {
    previousMonth: getShiftCalendarPeriodForMonth(basePeriod.year, basePeriod.month - 1),
    currentMonth: getShiftCalendarPeriodForMonth(basePeriod.year, basePeriod.month),
  };

  const resolvedConfig: Required<MonthlyPayrollConfig> = {
    potonganBolosMode: config.potonganBolosMode ?? 'proporsional',
    potonganBolosNominal: Math.max(0, Number(config.potonganBolosNominal) || 0),
    potonganTidakAbsenPulangNominal:
      config.potonganTidakAbsenPulangNominal !== undefined
        ? Math.max(0, Number(config.potonganTidakAbsenPulangNominal) || 0)
        : 10000,
    potongGajiCutiIzinSakit: config.potongGajiCutiIzinSakit ?? true,
    toleransiTerlambatMenit:
      config.toleransiTerlambatMenit !== undefined
        ? Math.max(0, Number(config.toleransiTerlambatMenit) || 0)
        : 30,
    potonganTerlambatPerKejadian:
      config.potonganTerlambatPerKejadian !== undefined
        ? Math.max(0, Number(config.potonganTerlambatPerKejadian) || 0)
        : 5000,
    sertakanPotonganKasbon: Boolean(config.sertakanPotonganKasbon),
    defaultWorkingDaysDivisor: Math.max(
      1,
      Number(config.defaultWorkingDaysDivisor) || PAYROLL_PRORATE_DIVISOR_DAYS
    ),
    ongoingPayrollMode: config.ongoingPayrollMode === 'projected' ? 'projected' : 'accrued',
  };

  const todayStr = todayOverride || formatLocalIsoDate(new Date());
  const periodStatus: PayrollPeriodStatus =
    period.startDate > todayStr ? 'future' : period.endDate > todayStr ? 'ongoing' : 'completed';
  const calculationMode: PayrollCalculationMode =
    periodStatus === 'completed' ? 'final' : resolvedConfig.ongoingPayrollMode;
  const effectiveEvalEndDate = period.endDate > todayStr ? todayStr : period.endDate;
  const allDatesInFullPeriod = getDatesInRange(period.startDate, period.endDate);
  const totalCalendarDays = allDatesInFullPeriod.length;
  const allDatesInEvalRange =
    periodStatus === 'future' ? [] : getDatesInRange(period.startDate, effectiveEvalEndDate);
  const elapsedCalendarDays = allDatesInEvalRange.length;

  // Bangun rekap kehadiran, bolos, cuti, & lembur tepat pada rentang evaluasi
  const detailedReport = buildDetailedHrReport({
    karyawanList,
    presensiList,
    rosterList,
    lemburList,
    cutiList,
    startDate: period.startDate,
    endDate: period.endDate,
    todayOverride: todayStr,
  });

  const kpiBatch = calculateKpiAbsensiBatch({
    karyawanList,
    presensiList,
    rosterList,
    lemburList,
    cutiList,
    izinPulangAwalList,
    startDate: period.startDate,
    endDate: period.endDate,
    todayOverride: todayStr,
  });

  // Lookup O(1) master karyawan, presensi, roster, dan cuti by NIK
  const karyawanByNik = new Map<string, KaryawanRecord>();
  for (const k of karyawanList) {
    const key = (k.nik || '').trim().toUpperCase();
    if (key) karyawanByNik.set(key, k);
  }

  const presensiByNikDate = new Map<string, Map<string, PresensiRecord>>();
  for (const p of presensiList) {
    if (p.tanggal < period.startDate || p.tanggal > effectiveEvalEndDate) continue;
    const key = (p.nik || '').trim().toUpperCase();
    if (!key) continue;
    if (!presensiByNikDate.has(key)) presensiByNikDate.set(key, new Map());
    presensiByNikDate.get(key)!.set(p.tanggal, p);
  }

  const rosterByNikDate = new Map<string, Map<string, RosterShiftRecord>>();
  const fullRosterByNikDate = new Map<string, Map<string, RosterShiftRecord>>();
  for (const r of rosterList) {
    if (r.tanggal < period.startDate || r.tanggal > period.endDate) continue;
    const key = (r.nik || '').trim().toUpperCase();
    if (!key) continue;
    if (!fullRosterByNikDate.has(key)) fullRosterByNikDate.set(key, new Map());
    fullRosterByNikDate.get(key)!.set(r.tanggal, r);
    if (r.tanggal <= effectiveEvalEndDate && periodStatus !== 'future') {
      if (!rosterByNikDate.has(key)) rosterByNikDate.set(key, new Map());
      rosterByNikDate.get(key)!.set(r.tanggal, r);
    }
  }

  const cutiByNik = new Map<string, PerijinanCutiRecord[]>();
  for (const c of cutiList) {
    if (c.status !== 'Disetujui') continue;
    if (c.tgl_selesai < period.startDate || c.tgl_mulai > effectiveEvalEndDate) continue;
    const key = (c.nik || '').trim().toUpperCase();
    if (!key) continue;
    const arr = cutiByNik.get(key);
    if (arr) arr.push(c);
    else cutiByNik.set(key, [c]);
  }

  const lemburApprovedByNik = new Map<string, LemburRecord[]>();
  for (const l of lemburList) {
    if (l.status !== 'Disetujui') continue;
    if (l.tanggal < period.startDate || l.tanggal > effectiveEvalEndDate) continue;
    const key = (l.nik || '').trim().toUpperCase();
    if (!key) continue;
    const arr = lemburApprovedByNik.get(key);
    if (arr) arr.push(l);
    else lemburApprovedByNik.set(key, [l]);
  }

  const isOffText = (val?: string | null) => {
    const s = (val || '').trim().toLowerCase();
    return s.includes('libur') || s === 'off' || s.includes('(off)');
  };

  const rows: EmployeeMonthlyPayrollRow[] = detailedReport.summaryRows.map((summary, index) => {
    const nikUpper = (summary.nik || '').trim().toUpperCase();
    const emp = karyawanByNik.get(nikUpper);
    const kpi = kpiBatch[nikUpper];

    const empPresensiMap = presensiByNikDate.get(nikUpper) || new Map<string, PresensiRecord>();
    const empRosterMap = rosterByNikDate.get(nikUpper) || new Map<string, RosterShiftRecord>();
    const empFullRosterMap = fullRosterByNikDate.get(nikUpper) || new Map<string, RosterShiftRecord>();
    const empCutiList = cutiByNik.get(nikUpper) || [];

    const gajiPokokBulanan = Math.max(0, Number(emp?.gaji_pokok) || 0);
    const tunjanganBulanan = Math.max(0, Number(emp?.tunjangan) || 0);
    const rateLembur = Math.max(0, Number(emp?.rate_lembur) || 10000);
    const structuredKasbon = kasbonByNik?.[nikUpper];
    const legacySaldoKasbon = Math.max(0, Number(emp?.saldo_kasbon) || 0);
    const saldoKasbon = structuredKasbon ? structuredKasbon.sisaSaldoTotal : legacySaldoKasbon;

    const rawJoinDate = (emp?.tgl_bergabung || '').trim();
    const joinDate = /^\d{4}-\d{2}-\d{2}$/.test(rawJoinDate) ? rawJoinDate : '';
    const isProrataKaryawanBaru = Boolean(joinDate && joinDate > period.startDate);
    const effectiveEmpStartDate = isProrataKaryawanBaru ? joinDate : period.startDate;

    const uangLembur =
      summary.totalUangLembur > 0
        ? Math.round(summary.totalUangLembur)
        : Math.round(summary.totalJamLembur * rateLembur);

    // Helper status hari ini yang masih jam kerja / belum tap pulang
    const isTodayStillWorking = (tgl: string): boolean => {
      if (tgl !== todayStr) return false;
      const pToday = empPresensiMap.get(tgl);
      if (!pToday) return true;
      const hasM = Boolean(pToday.jam_masuk && pToday.jam_masuk.trim() !== '' && pToday.jam_masuk.trim() !== '-');
      const hasP = Boolean(pToday.jam_pulang && pToday.jam_pulang.trim() !== '' && pToday.jam_pulang.trim() !== '-');
      const sL = (pToday.status || '').toLowerCase();
      if (isOffText(sL) || classifyLeaveSubtype(sL) || sL.includes('alpha') || sL.includes('bolos')) {
        return false;
      }
      return !(hasM && hasP);
    };

    // Hitung segmen Pra-Join (tanggal < Tanggal Bergabung) agar TIDAK pernah dihitung Alpha/Bolos
    // Gunakan seluruh rentang periode (startDate..endDate) agar prorata mode 'projected'/'final' selalu akurat
    const fullPreJoinDates = isProrataKaryawanBaru
      ? allDatesInFullPeriod.filter((d) => d < effectiveEmpStartDate)
      : [];
    const evalPreJoinDates = isProrataKaryawanBaru
      ? allDatesInEvalRange.filter((d) => d < effectiveEmpStartDate)
      : [];
    const totalHariBelumBergabung = evalPreJoinDates.length > 0 ? evalPreJoinDates.length : fullPreJoinDates.length;

    let praJoinLabel: string | undefined;
    if (fullPreJoinDates.length > 0) {
      const displayPreDates = evalPreJoinDates.length > 0 ? evalPreJoinDates : fullPreJoinDates;
      const lastPreJoinIso = displayPreDates[displayPreDates.length - 1];
      praJoinLabel = `${formatIndonesianShortDate(displayPreDates[0])} – ${formatIndonesianShortDate(lastPreJoinIso)} (${displayPreDates.length} hari)`;
    }

    // Kumpulkan tanggal kerja terjadwal MULAI dari tanggal efektif bergabung (>= effectiveEmpStartDate)
    const scheduledDatesMap = new Map<string, { shiftJadwal: string; rosterRec?: RosterShiftRecord }>();
    if (periodStatus !== 'future' && effectiveEmpStartDate <= effectiveEvalEndDate) {
      const postJoinRosterEntries = Array.from(empRosterMap.entries()).filter(
        ([tgl]) => tgl >= effectiveEmpStartDate
      );
      if (postJoinRosterEntries.length > 0) {
        postJoinRosterEntries.forEach(([tgl, r]) => {
          if (!isOffText(r.shift)) {
            scheduledDatesMap.set(tgl, { shiftJadwal: r.shift || 'Shift 1', rosterRec: r });
          }
        });
      } else {
        allDatesInEvalRange.forEach((d) => {
          if (d < effectiveEmpStartDate) return;
          const dayOfWeek = new Date(d + 'T00:00:00').getDay();
          if (dayOfWeek !== 0) {
            scheduledDatesMap.set(d, { shiftJadwal: 'Shift 1' });
          }
        });
      }

      // Sertakan juga tanggal >= joinDate di mana karyawan melakukan tap presensi non-libur
      empPresensiMap.forEach((p, tgl) => {
        if (tgl < effectiveEmpStartDate) return;
        if (!scheduledDatesMap.has(tgl) && !isOffText(p.status) && !isOffText(p.shift)) {
          scheduledDatesMap.set(tgl, {
            shiftJadwal: empRosterMap.get(tgl)?.shift || p.shift || 'Shift 1',
            rosterRec: empRosterMap.get(tgl),
          });
        }
      });
    }

    const sortedDates = Array.from(scheduledDatesMap.keys()).sort();
    const evaluatedDates = sortedDates.filter((d) => !isTodayStillWorking(d));

    const totalJadwalKerja =
      periodStatus === 'future'
        ? 0
        : isProrataKaryawanBaru
        ? evaluatedDates.length
        : evaluatedDates.length > 0
        ? evaluatedDates.length
        : summary.totalJadwalKerja;

    // Untuk karyawan baru (prorata), hitung hari kerja penuh & hari kerja post-join pada SELURUH periode
    const isWorkingInFullPeriod = (d: string): boolean => {
      const r = empFullRosterMap.get(d);
      if (r) return !isOffText(r.shift);
      return new Date(d + 'T00:00:00').getDay() !== 0;
    };
    const fullPostJoinWorkDaysCount = isProrataKaryawanBaru
      ? allDatesInFullPeriod.filter((d) => d >= effectiveEmpStartDate && isWorkingInFullPeriod(d)).length
      : totalJadwalKerja;
    const totalHariKerjaPeriodePenuh = isProrataKaryawanBaru
      ? allDatesInFullPeriod.filter((d) => isWorkingInFullPeriod(d)).length
      : totalJadwalKerja;

    // Pembagi prorate potongan tidak masuk kerja WAJIB tetap 26 hari (misal tidak masuk 2 hari = 2/26 × Gaji Pokok)
    const pembagiPotonganTidakMasuk = resolvedConfig.defaultWorkingDaysDivisor;
    const upahHarian = gajiPokokBulanan > 0 ? Math.round(gajiPokokBulanan / pembagiPotonganTidakMasuk) : 0;

    // Pembagi prorata khusus karyawan baru masuk di tengah periode
    const pembagiProrataJoin =
      totalHariKerjaPeriodePenuh > 0
        ? totalHariKerjaPeriodePenuh
        : pembagiPotonganTidakMasuk;

    // Hitung Gaji Pokok & Tunjangan sesuai mode kalkulasi ('accrued' | 'projected' | 'final')
    let gajiPokok: number;
    let tunjangan: number;
    if (calculationMode === 'accrued') {
      const accruedRatio =
        periodStatus === 'future' || totalJadwalKerja <= 0
          ? 0
          : Math.min(1, totalJadwalKerja / pembagiPotonganTidakMasuk);
      gajiPokok = Math.min(gajiPokokBulanan, Math.round(gajiPokokBulanan * accruedRatio));
      tunjangan = Math.min(tunjanganBulanan, Math.round(tunjanganBulanan * accruedRatio));
    } else if (isProrataKaryawanBaru) {
      gajiPokok =
        fullPostJoinWorkDaysCount > 0
          ? Math.min(
              gajiPokokBulanan,
              Math.round((gajiPokokBulanan * fullPostJoinWorkDaysCount) / pembagiProrataJoin)
            )
          : 0;
      tunjangan =
        fullPostJoinWorkDaysCount > 0
          ? Math.min(
              tunjanganBulanan,
              Math.round((tunjanganBulanan * fullPostJoinWorkDaysCount) / pembagiProrataJoin)
            )
          : 0;
    } else {
      gajiPokok = gajiPokokBulanan;
      tunjangan = tunjanganBulanan;
    }

    let totalHadir = 0;
    let totalHariDibayar = 0;
    let totalTidakAbsenPulang = 0;
    let totalTidakHadirTanpaAbsen = 0;
    let totalHariCuti = 0;
    let totalHariSakit = 0;
    let totalHariIzin = 0;
    let totalTerlambat = 0;
    let totalMenitTerlambat = 0;
    let totalHariTerlambatDipotong = 0;
    let akumulasiMenitTerlambat = 0;
    let potonganTerlambat = 0;

    const detailTidakHadirItems: PayrollAbsenceDetailItem[] = [];
    const detailTerlambatItems: PayrollLateDetailItem[] = [];
    const auditWarnings: PayrollAuditWarning[] = [];

    const checkLatenessForDate = (
      tgl: string,
      p: PresensiRecord,
      r: RosterShiftRecord | undefined,
      shiftJadwal: string
    ) => {
      const lateMins = extractOrComputeLateMinutes(p, r);
      const isMarkedLate = lateMins > 0;
      if (!isMarkedLate) return;
      totalTerlambat++;
      totalMenitTerlambat += lateMins;
      akumulasiMenitTerlambat += lateMins;
      const melewatiToleransi = akumulasiMenitTerlambat > resolvedConfig.toleransiTerlambatMenit;
      const denda = melewatiToleransi ? resolvedConfig.potonganTerlambatPerKejadian : 0;
      if (melewatiToleransi && denda > 0) {
        totalHariTerlambatDipotong++;
        potonganTerlambat += denda;
      }
      detailTerlambatItems.push({
        tanggal: tgl,
        shiftJadwal,
        jamMasuk: p.jam_masuk || '-',
        menitTerlambat: lateMins,
        akumulasiMenit: akumulasiMenitTerlambat,
        melewatiToleransi,
        potonganNominal: denda,
        keterangan: p.catatan || `Terlambat ${lateMins} mnt`,
      });
    };

    const checkPresensiTimeAnomalies = (tgl: string, p: PresensiRecord) => {
      const note = p.catatan || '';
      const wmsMatch = note.match(/Presensi Masuk via WMS \((\d{2}:\d{2}(?::\d{2})?)\)/i);
      const actIn = parsePayrollTimeToMinutes(p.jam_masuk);
      if (wmsMatch && wmsMatch[1] && actIn !== null) {
        const noteIn = parsePayrollTimeToMinutes(wmsMatch[1]);
        if (noteIn !== null && Math.abs(actIn - noteIn) >= 2) {
          auditWarnings.push({
            id: `TIME_${tgl}_${p.id || 'x'}`,
            type: 'PRESENSI_TIME_MISMATCH',
            severity: 'error',
            tanggal: tgl,
            title: `Jam Masuk (${(p.jam_masuk || '').slice(0, 5)}) ≠ Catatan Tap Asli (${wmsMatch[1].slice(0, 5)})`,
            detail: `Log presensi mencatat tap WMS asli pukul ${wmsMatch[1]}, tetapi kolom jam_masuk tersimpan ${p.jam_masuk}. Periksa agar tidak kena denda telat keliru.`,
            presensiId: p.id,
            recoveredJamMasuk: wmsMatch[1],
          });
        }
      }
      const actOut = parsePayrollTimeToMinutes(p.jam_pulang);
      if (actIn !== null && actOut !== null && Math.abs(actOut - actIn) < 5) {
        auditWarnings.push({
          id: `SAME_INOUT_${tgl}_${p.id || 'x'}`,
          type: 'PRESENSI_TIME_MISMATCH',
          severity: 'warning',
          tanggal: tgl,
          title: `Jam Masuk & Pulang Hampir Identik (${(p.jam_masuk || '').slice(0, 5)} – ${(p.jam_pulang || '').slice(0, 5)})`,
          detail: `Selisih absen masuk dan pulang kurang dari 5 menit. Kemungkinan lupa absen pagi lalu tap 2x saat pulang.`,
          presensiId: p.id,
        });
      }
    };

    evaluatedDates.forEach((tgl) => {
      const meta = scheduledDatesMap.get(tgl)!;
      const p = empPresensiMap.get(tgl);
      const r = meta.rosterRec || empRosterMap.get(tgl);
      const shiftJadwal = r?.shift || p?.shift || meta.shiftJadwal || 'Shift 1';

      if (isOffText(p?.status) || isOffText(r?.shift)) {
        return;
      }

      const hasMasuk = Boolean(p?.jam_masuk && p.jam_masuk.trim() !== '' && p.jam_masuk.trim() !== '-');
      const hasPulang = Boolean(p?.jam_pulang && p.jam_pulang.trim() !== '' && p.jam_pulang.trim() !== '-');
      const pStatusLower = (p?.status || '').trim().toLowerCase();
      const isAlphaStatus = pStatusLower.includes('alpha') || pStatusLower.includes('bolos') || (r?.shift || '').toLowerCase().includes('bolos') || (r?.shift || '').toLowerCase().includes('alpha');

      const matchingCuti = empCutiList.find((c) => tgl >= c.tgl_mulai && tgl <= c.tgl_selesai);
      const leaveFromPresensi = classifyLeaveSubtype(p?.status || '');
      const leaveFromRoster = classifyLeaveSubtype(r?.shift || '');
      const leaveFromForm = matchingCuti ? classifyLeaveSubtype(matchingCuti.jenis || 'Cuti') || 'CUTI' : null;

      // 1) Hadir Lengkap (Datang & Pulang ada)
      if (p && hasMasuk && hasPulang && !leaveFromPresensi && !isAlphaStatus) {
        totalHadir++;
        totalHariDibayar++;
        checkLatenessForDate(tgl, p, r, shiftJadwal);
        checkPresensiTimeAnomalies(tgl, p);

        // Double-Check Konflik: Ada Cuti/Izin/Sakit Disetujui di tanggal ini, tapi di tabel presensi tercatat Hadir!
        if (matchingCuti) {
          const isSynthetic =
            !(p.catatan || '').includes('Presensi Masuk via WMS') &&
            (p.jam_masuk === '08:00:00' || p.jam_masuk === '09:00:00') &&
            (p.jam_pulang === '17:00:00' || p.jam_pulang === '18:00:00');
          const cutiSubtype: 'Cuti' | 'Izin' | 'Sakit' =
            leaveFromForm === 'SAKIT' ? 'Sakit' : leaveFromForm === 'IZIN' ? 'Izin' : 'Cuti';
          auditWarnings.push({
            id: `CUTI_CONFLICT_${tgl}_${p.id || 'x'}`,
            type: 'CUTI_CONFLICT',
            severity: 'error',
            tanggal: tgl,
            title: isSynthetic
              ? `Konflik Cuti vs Presensi Manual (${matchingCuti.jenis || cutiSubtype} Disetujui)`
              : `Konflik ${matchingCuti.jenis || cutiSubtype} Disetujui vs Tap Presensi Hadir`,
            detail: isSynthetic
              ? `Pengajuan ${matchingCuti.jenis} (${matchingCuti.tgl_mulai} s/d ${matchingCuti.tgl_selesai}) berstatus Disetujui, namun tertimpa input manual Hadir (${(p.jam_masuk || '').slice(0, 5)}–${(p.jam_pulang || '').slice(0, 5)}, "${p.catatan || '-'}") sehingga cuti tidak terpotong.`
              : `Pengajuan ${matchingCuti.jenis} berstatus Disetujui, namun terdapat tap presensi masuk ${(p.jam_masuk || '').slice(0, 5)}–${(p.jam_pulang || '').slice(0, 5)}. Konfirmasi apakah karyawan batal ${cutiSubtype.toLowerCase()} atau tetap dipotong.`,
            presensiId: p.id,
            rosterId: r?.id,
            cutiId: matchingCuti.id,
            cutiSubtype,
            cutiAlasan: matchingCuti.alasan || matchingCuti.jenis || cutiSubtype,
            isSyntheticPresensi: isSynthetic,
          });
        }
        return;
      }

      // 2) Absen Datang tapi Tidak Absen Pulang -> Denda Rp 10.000/kejadian, TETAP DIBAYAR gaji harian
      if (p && hasMasuk && !hasPulang && !leaveFromPresensi) {
        totalTidakAbsenPulang++;
        totalHariDibayar++;
        const dendaTakPulang = resolvedConfig.potonganTidakAbsenPulangNominal;
        detailTidakHadirItems.push({
          tanggal: tgl,
          shiftJadwal,
          tipe: 'TIDAK_ABSEN_PULANG',
          statusLabel: 'Datang, Tidak Absen Pulang',
          alasan: `Absen masuk ${p.jam_masuk}, tidak absen pulang (tetap dibayar gaji, denda Rp ${dendaTakPulang.toLocaleString('id-ID')})${p.catatan ? ` · ${p.catatan}` : ''}`,
          jamMasuk: p.jam_masuk || undefined,
          jamPulang: undefined,
          presensiId: p.id,
          rosterId: r?.id,
          potonganNominal: dendaTakPulang,
          dibayarGajiHarian: true,
        });
        checkLatenessForDate(tgl, p, r, shiftJadwal);
        return;
      }

      // 3) Cuti / Izin / Sakit -> Tidak dibayar gaji (potong upah harian)
      const leaveSubtype = leaveFromPresensi || leaveFromForm || leaveFromRoster;
      if (leaveSubtype && !isAlphaStatus) {
        if (leaveSubtype === 'SAKIT') totalHariSakit++;
        else if (leaveSubtype === 'IZIN') totalHariIzin++;
        else totalHariCuti++;

        const potLeave = resolvedConfig.potongGajiCutiIzinSakit ? upahHarian : 0;
        const label =
          leaveSubtype === 'SAKIT'
            ? 'Sakit (Unpaid)'
            : leaveSubtype === 'IZIN'
            ? 'Izin (Unpaid)'
            : 'Cuti (Unpaid)';
        detailTidakHadirItems.push({
          tanggal: tgl,
          shiftJadwal,
          tipe: leaveSubtype,
          statusLabel: label,
          alasan:
            matchingCuti?.alasan ||
            p?.catatan ||
            (leaveSubtype === 'SAKIT'
              ? 'Sakit — tidak dibayar gaji harian'
              : leaveSubtype === 'IZIN'
              ? 'Izin — tidak dibayar gaji harian'
              : 'Cuti — tidak dibayar gaji harian'),
          jamMasuk: p?.jam_masuk || undefined,
          jamPulang: p?.jam_pulang || undefined,
          presensiId: p?.id,
          rosterId: r?.id,
          potonganNominal: potLeave,
          dibayarGajiHarian: !resolvedConfig.potongGajiCutiIzinSakit,
        });
        return;
      }

      // 4) Tidak Hadir / Tanpa Absen (kecuali Libur) -> Potong Gaji Harian
      totalTidakHadirTanpaAbsen++;
      const potAbsent =
        resolvedConfig.potonganBolosMode === 'proporsional'
          ? upahHarian
          : resolvedConfig.potonganBolosMode === 'nominal'
          ? resolvedConfig.potonganBolosNominal
          : 0;
      detailTidakHadirItems.push({
        tanggal: tgl,
        shiftJadwal,
        tipe: 'TIDAK_HADIR',
        statusLabel: isAlphaStatus ? 'Alpha / Bolos' : 'Tidak Ada Absen',
        alasan: p?.catatan || 'Tidak ada absen datang & pulang pada hari kerja (bukan Libur)',
        jamMasuk: p?.jam_masuk || undefined,
        jamPulang: p?.jam_pulang || undefined,
        presensiId: p?.id,
        rosterId: r?.id,
        potonganNominal: potAbsent,
        dibayarGajiHarian: false,
      });
    });

    const totalHariCutiIzinSakit = totalHariCuti + totalHariSakit + totalHariIzin;
    const potonganTidakAbsenPulang = Math.round(
      totalTidakAbsenPulang * resolvedConfig.potonganTidakAbsenPulangNominal
    );
    const potonganTidakHadir =
      totalTidakHadirTanpaAbsen > 0
        ? resolvedConfig.potonganBolosMode === 'proporsional'
          ? Math.round((totalTidakHadirTanpaAbsen / pembagiPotonganTidakMasuk) * gajiPokokBulanan)
          : resolvedConfig.potonganBolosMode === 'nominal'
          ? Math.round(resolvedConfig.potonganBolosNominal * totalTidakHadirTanpaAbsen)
          : 0
        : 0;
    const potonganCutiIzinSakit =
      resolvedConfig.potongGajiCutiIzinSakit && totalHariCutiIzinSakit > 0
        ? Math.round((totalHariCutiIzinSakit / pembagiPotonganTidakMasuk) * gajiPokokBulanan)
        : 0;

    const potonganBolos = potonganTidakHadir + potonganCutiIzinSakit + potonganTidakAbsenPulang;
    const totalHariBolos = totalTidakHadirTanpaAbsen + totalTidakAbsenPulang;

    const scheduledKasbonAmount = structuredKasbon ? structuredKasbon.potonganPeriode : legacySaldoKasbon;
    const scheduledKasbonBulanan = resolvedConfig.sertakanPotonganKasbon ? scheduledKasbonAmount : 0;
    const potonganKasbon =
      calculationMode === 'accrued' ? 0 : scheduledKasbonBulanan;

    const totalPendapatanKotor = gajiPokok + tunjangan + uangLembur;
    const totalPotongan =
      potonganTidakAbsenPulang +
      potonganTidakHadir +
      potonganCutiIzinSakit +
      potonganTerlambat +
      potonganKasbon;
    const gajiBersih = Math.max(0, totalPendapatanKotor - totalPotongan);

    // Double-Check Lembur: deteksi duplikat/irisan jam, nominal ≠ durasi × rate, lembur menabrak jam kerja shift, & lembur di hari Cuti
    const empApprovedLemburs = lemburApprovedByNik.get(nikUpper) || [];
    const seenByDate = new Map<string, Array<{ rec: LemburRecord; interval: [number, number] | null }>>();
    for (const l of empApprovedLemburs) {
      const dur = Number(l.durasi_jam) || 0;
      const rate = Number(l.rate_lembur) || rateLembur || 10000;
      const tot = Number(l.total_lembur) || 0;
      const expected = Math.round(dur * rate);
      const startStr = normalizeTimeToHHMM(l.jam_mulai) || (l.jam_mulai || '').slice(0, 5);
      const endStr = normalizeTimeToHHMM(l.jam_selesai) || (l.jam_selesai || '').slice(0, 5);
      const lemInterval = toNormalizedTimeInterval(l.jam_mulai, l.jam_selesai);

      // 1. Cek duplikat atau jam beririsan pada tanggal yang sama
      const prevList = seenByDate.get(l.tanggal) || [];
      const overlappingPrev = prevList.find((prev) => {
        if (
          (normalizeTimeToHHMM(prev.rec.jam_mulai) || '') === startStr &&
          (normalizeTimeToHHMM(prev.rec.jam_selesai) || '') === endStr
        ) {
          return true;
        }
        if (lemInterval && prev.interval) {
          return Boolean(getIntervalsOverlapMinutes(lemInterval, prev.interval));
        }
        return false;
      });
      if (overlappingPrev) {
        const prevStart = normalizeTimeToHHMM(overlappingPrev.rec.jam_mulai);
        const prevEnd = normalizeTimeToHHMM(overlappingPrev.rec.jam_selesai);
        const isExact = prevStart === startStr && prevEnd === endStr;
        auditWarnings.push({
          id: `LEMBUR_DUP_${l.id}`,
          type: 'LEMBUR_DUPLICATE',
          severity: 'error',
          tanggal: l.tanggal,
          title: isExact
            ? `Duplikat Lembur Disetujui (${startStr}–${endStr})`
            : `Jam Lembur Bentrok (${startStr}–${endStr} vs ${prevStart}–${prevEnd})`,
          detail: `Terdapat 2 pengajuan lembur Disetujui pada tanggal sama yang beririsan (${dur} jam, Rp ${tot.toLocaleString('id-ID')}). Periksa tab Lembur untuk menghapus duplikatnya.`,
          lemburId: l.id,
        });
      }
      prevList.push({ rec: l, interval: lemInterval });
      seenByDate.set(l.tanggal, prevList);

      // 2. Cek nominal lembur ≠ durasi × rate
      if (tot > 0 && expected > 0 && Math.abs(tot - expected) > 100) {
        auditWarnings.push({
          id: `LEMBUR_NOMINAL_${l.id}`,
          type: 'LEMBUR_NOMINAL_MISMATCH',
          severity: 'error',
          tanggal: l.tanggal,
          title: `Nominal Lembur Tidak Sesuai (${dur}j × Rp ${rate.toLocaleString('id-ID')})`,
          detail: `Tersimpan Rp ${tot.toLocaleString('id-ID')}, seharusnya Rp ${expected.toLocaleString('id-ID')} (${startStr}–${endStr}). Edit di tab Lembur.`,
          lemburId: l.id,
        });
      }

      // 3. Cek lembur di tanggal Cuti/Izin/Sakit Disetujui
      const cutiOnLemburDate = empCutiList.find((c) => {
        const jLow = (c.jenis || '').toLowerCase();
        if (jLow.includes('pulang cepat') || jLow.includes('pulang awal')) return false;
        return l.tanggal >= c.tgl_mulai && l.tanggal <= c.tgl_selesai;
      });
      if (cutiOnLemburDate) {
        auditWarnings.push({
          id: `LEMBUR_CUTI_${l.id}`,
          type: 'LEMBUR_ON_CUTI',
          severity: 'error',
          tanggal: l.tanggal,
          title: `Lembur di Hari ${cutiOnLemburDate.jenis || 'Cuti/Izin'} (${startStr}–${endStr})`,
          detail: `Karyawan tercatat ${cutiOnLemburDate.jenis} Disetujui pada ${l.tanggal}, tetapi juga memiliki lembur ${dur} jam (Rp ${tot.toLocaleString('id-ID')}). Verifikasi di tab Lembur / Cuti.`,
          lemburId: l.id,
          cutiId: cutiOnLemburDate.id,
        });
      }

      // 4. Cek lembur menabrak jam kerja shift reguler (kecuali Lembur Jam Istirahat resmi <= 1 jam yang sudah disetujui)
      if (lemInterval) {
        const shiftResolved = resolveWorkShiftWindow({
          roster: empRosterMap.get(l.tanggal) || null,
          presensi: empPresensiMap.get(l.tanggal) || null,
        });
        if (shiftResolved.interval && !shiftResolved.isOff && !shiftResolved.isLeave) {
          const workOv = getIntervalsOverlapMinutes(lemInterval, shiftResolved.interval);
          const isValidBreakOt =
            isBreakOvertimeDescription(l.deskripsi) &&
            isEligibleBreakOvertimeInterval(lemInterval, shiftResolved.interval);
          if (workOv && !isValidBreakOt) {
            auditWarnings.push({
              id: `LEMBUR_WORK_${l.id}`,
              type: 'LEMBUR_OVERLAP_WORK',
              severity: 'error',
              tanggal: l.tanggal,
              title: `Lembur Menabrak Jam Kerja ${shiftResolved.shiftName} (${startStr}–${endStr})`,
              detail: `Jam lembur beririsan ${workOv.overlapMinutes} menit (${formatMinutesToHHMM(workOv.overlapStart)}–${formatMinutesToHHMM(workOv.overlapEnd)}) dengan jam kerja ${shiftResolved.shiftName} (${shiftResolved.windowLabel}). Verifikasi di tab Lembur.`,
              lemburId: l.id,
            });
          }
        }
      }
    }

    // Double-Check Karyawan Baru: tgl_bergabung kosong namun ada >= 3 hari beruntun tanpa absen sebelum tap pertama
    if (!joinDate && gajiPokokBulanan > 0 && empPresensiMap.size > 0 && totalTidakHadirTanpaAbsen >= 3) {
      const firstTapDate = Array.from(empPresensiMap.keys()).sort()[0];
      const leadingMissing = detailTidakHadirItems.filter(
        (item) => item.tipe === 'TIDAK_HADIR' && item.tanggal < firstTapDate
      );
      if (leadingMissing.length >= 3) {
        auditWarnings.push({
          id: `MISSING_JOIN_${nikUpper}`,
          type: 'MISSING_JOIN_DATE',
          severity: 'warning',
          tanggal: firstTapDate,
          title: `Kemungkinan Karyawan Baru (${leadingMissing.length} Hari Tanpa Absen Sebelum ${firstTapDate})`,
          detail: `Tanggal bergabung (tgl_bergabung) masih kosong di Master Karyawan, sehingga ${leadingMissing.length} hari sebelum presensi pertama dihitung Tidak Hadir/Bolos. Isi tgl_bergabung di menu Karyawan jika karyawan baru masuk tengah periode.`,
        });
      }
    }

    return {
      no: index + 1,
      nik: summary.nik,
      nama: summary.nama,
      divisi: summary.divisi,
      jabatan: emp?.jabatan || emp?.role || '-',
      payrollMonthKey: period.monthKey,
      payrollPeriodLabel: period.label,
      startDate: period.startDate,
      endDate: period.endDate,
      tglBergabung: joinDate || undefined,
      isProrataKaryawanBaru,
      totalHariKerjaPeriodePenuh,
      totalHariBelumBergabung,
      praJoinLabel,
      gajiPokokBulanan,
      tunjanganBulanan,
      totalJadwalKerja,
      totalHadir,
      totalHariDibayar,
      totalTidakAbsenPulang,
      totalTidakHadirTanpaAbsen,
      totalTerlambat,
      totalMenitTerlambat,
      toleransiTerlambatMenit: resolvedConfig.toleransiTerlambatMenit,
      totalHariTerlambatDipotong,
      totalHariCuti,
      totalHariSakit,
      totalHariIzin,
      totalHariCutiIzinSakit,
      totalHariBolos,
      totalBolosTidakAbsenPulang: totalTidakAbsenPulang,
      totalBolosTidakAbsenDatang: totalTidakHadirTanpaAbsen,
      totalJamLembur: summary.totalJamLembur,
      nilaiKpi: kpi?.nilaiKpiAbsensi ?? 100,
      gradeKpi: kpi?.grade ?? '-',
      gajiPokok,
      tunjangan,
      rateLembur,
      uangLembur,
      upahHarian,
      potonganTidakAbsenPulang,
      potonganTidakHadir,
      potonganCutiIzinSakit,
      potonganBolos,
      potonganTerlambat,
      potonganKasbon,
      scheduledKasbonBulanan,
      saldoKasbon,
      sedangBekerjaHariIni: summary.sedangBekerjaHariIni,
      jamMasukHariIni: summary.jamMasukHariIni,
      totalPendapatanKotor,
      totalPotongan,
      gajiBersih,
      detailTidakHadirItems,
      detailTerlambatItems,
      auditWarnings,
      summaryRow: summary,
    };
  });

  const totals: MonthlyPayrollSummaryTotals = rows.reduce(
    (acc, r) => {
      acc.totalKaryawan += 1;
      acc.totalJadwalKerja += r.totalJadwalKerja;
      acc.totalHadir += r.totalHadir;
      acc.totalHariDibayar += r.totalHariDibayar;
      acc.totalTidakAbsenPulang += r.totalTidakAbsenPulang;
      acc.totalTidakHadirTanpaAbsen += r.totalTidakHadirTanpaAbsen;
      acc.totalTerlambat += r.totalTerlambat;
      acc.totalHariTerlambatDipotong += r.totalHariTerlambatDipotong;
      acc.totalHariCuti += r.totalHariCuti;
      acc.totalHariCutiIzinSakit += r.totalHariCutiIzinSakit;
      acc.totalHariBolos += r.totalHariBolos;
      acc.totalJamLembur += r.totalJamLembur;
      acc.totalGajiPokok += r.gajiPokok;
      acc.totalTunjangan += r.tunjangan;
      acc.totalUangLembur += r.uangLembur;
      acc.totalPotonganTidakAbsenPulang += r.potonganTidakAbsenPulang;
      acc.totalPotonganTidakHadir += r.potonganTidakHadir;
      acc.totalPotonganCutiIzinSakit += r.potonganCutiIzinSakit;
      acc.totalPotonganBolos += r.potonganBolos;
      acc.totalPotonganTerlambat += r.potonganTerlambat;
      acc.totalPotonganKasbon += r.potonganKasbon;
      acc.totalPotongan += r.totalPotongan;
      acc.totalPendapatanKotor += r.totalPendapatanKotor;
      acc.totalGajiBersih += r.gajiBersih;
      acc.totalAuditWarnings += r.auditWarnings.length;
      if (r.auditWarnings.length > 0) acc.totalEmployeesWithAuditWarnings += 1;
      return acc;
    },
    {
      totalKaryawan: 0,
      totalJadwalKerja: 0,
      totalHadir: 0,
      totalHariDibayar: 0,
      totalTidakAbsenPulang: 0,
      totalTidakHadirTanpaAbsen: 0,
      totalTerlambat: 0,
      totalHariTerlambatDipotong: 0,
      totalHariCuti: 0,
      totalHariCutiIzinSakit: 0,
      totalHariBolos: 0,
      totalJamLembur: 0,
      totalGajiPokok: 0,
      totalTunjangan: 0,
      totalUangLembur: 0,
      totalPotonganTidakAbsenPulang: 0,
      totalPotonganTidakHadir: 0,
      totalPotonganCutiIzinSakit: 0,
      totalPotonganBolos: 0,
      totalPotonganTerlambat: 0,
      totalPotonganKasbon: 0,
      totalPotongan: 0,
      totalPendapatanKotor: 0,
      totalGajiBersih: 0,
      totalAuditWarnings: 0,
      totalEmployeesWithAuditWarnings: 0,
    }
  );

  return {
    period,
    periodStatus,
    calculationMode,
    todayDate: todayStr,
    effectiveEvalEndDate,
    elapsedCalendarDays,
    totalCalendarDays,
    totalSedangBekerjaHariIni: detailedReport.totalSedangBekerjaHariIni,
    shiftCalendarMonths,
    config: resolvedConfig,
    rows,
    totals,
  };
}

/**
 * Ekspor Rekap Kalkulasi Gaji Bulanan (Siklus 26 s/d 25) ke file Excel (.xlsx)
 */
export function exportMonthlyPayrollToXlsx(result: MonthlyPayrollResult): void {
  const wb = XLSX.utils.book_new();
  const { period, shiftCalendarMonths, rows, totals, config } = result;

  const bolosModeLabel =
    config.potonganBolosMode === 'proporsional'
      ? `Prorate ${config.defaultWorkingDaysDivisor} Hari (Tidak Masuk / ${config.defaultWorkingDaysDivisor} × Gaji Pokok)`
      : config.potonganBolosMode === 'nominal'
      ? `Nominal Tetap Rp ${config.potonganBolosNominal.toLocaleString('id-ID')} / hari`
      : 'Tanpa Potongan Tidak Hadir';

  const statusModeLine =
    result.periodStatus === 'future'
      ? `Status Periode: Belum Dimulai (mulai ${period.startDate}; seluruh kalkulasi bernilai 0)`
      : result.periodStatus === 'ongoing'
      ? `Status Periode: Sedang Berjalan (Hari ke-${result.elapsedCalendarDays}/${result.totalCalendarDays} · Evaluasi s/d ${result.effectiveEvalEndDate}) | Mode Kalkulasi: ${
          result.calculationMode === 'accrued'
            ? `Akrual Berjalan (Hari Terevaluasi/${config.defaultWorkingDaysDivisor} × Gaji Pokok)`
            : 'Proyeksi Akhir Periode (Asumsi sisa hari hadir penuh)'
        }`
      : 'Status Periode: Selesai (Kalkulasi Final)';

  const sheetData: any[][] = [
    [`REKAP KALKULASI GAJI BULANAN KARYAWAN — PERIODE ${period.label.toUpperCase()}`],
    [`Siklus Periode Gaji (Cut-off 26–25): ${period.startDate} s/d ${period.endDate} (${period.rangeLabel})`],
    [statusModeLine],
    [
      `Sumber Jadwal Shift (Kalender 1–Akhir Bulan): ${shiftCalendarMonths.previousMonth.label} (${shiftCalendarMonths.previousMonth.startDate}..${shiftCalendarMonths.previousMonth.endDate}) & ${shiftCalendarMonths.currentMonth.label} (${shiftCalendarMonths.currentMonth.startDate}..${shiftCalendarMonths.currentMonth.endDate})`,
    ],
    [
      `Aturan Potongan & Lembur: Datang Tak Pulang = Rp ${config.potonganTidakAbsenPulangNominal.toLocaleString('id-ID')}/kejadian (gaji dibayar) | Tidak Hadir = ${bolosModeLabel} | Cuti/Izin/Sakit = ${config.potongGajiCutiIzinSakit ? `Unpaid (Prorate ${config.defaultWorkingDaysDivisor} Hari)` : 'Dibayar'} | Telat = Toleransi ${config.toleransiTerlambatMenit} mnt/bln lalu Rp ${config.potonganTerlambatPerKejadian.toLocaleString('id-ID')}/hari | Lembur = >=30 mnt dibulatkan 1 jam, <30 mnt dihitung 0`,
    ],
    [`Dicetak pada: ${new Date().toLocaleString('id-ID')}`],
    [],
    [
      'No',
      'NIK',
      'Nama Karyawan',
      'Divisi',
      'Jadwal (Hari)',
      'Hadir Lengkap',
      'Dibayar (Hari)',
      'Tak Pulang (Kali)',
      'Cuti/Izin/Sakit',
      'Tidak Hadir (Hari)',
      'Telat (Kali / Mnt)',
      'Telat >30m (Hari)',
      'Lembur ACC (Jam)',
      'Nilai KPI',
      'Gaji Pokok (Rp)',
      'Tunjangan (Rp)',
      'Upah Lembur (Rp)',
      'Pendapatan Kotor (Rp)',
      'Denda Tak Pulang (Rp)',
      'Pot. Tidak Hadir (Rp)',
      'Pot. Cuti/Izin/Sakit (Rp)',
      'Pot. Telat >30m (Rp)',
      'Pot. Kasbon (Rp)',
      'Total Potongan (Rp)',
      'Gaji Bersih / Take-Home Pay (Rp)',
      'Status Masuk / Prorata',
    ],
  ];

  rows.forEach((r) => {
    sheetData.push([
      r.no,
      r.nik,
      r.nama,
      r.divisi,
      r.totalJadwalKerja,
      r.totalHadir,
      r.totalHariDibayar,
      r.totalTidakAbsenPulang,
      r.totalHariCutiIzinSakit,
      r.totalTidakHadirTanpaAbsen,
      `${r.totalTerlambat}x (${r.totalMenitTerlambat} mnt)`,
      r.totalHariTerlambatDipotong,
      r.totalJamLembur,
      `${r.nilaiKpi} (${r.gradeKpi})`,
      r.gajiPokok,
      r.tunjangan,
      r.uangLembur,
      r.totalPendapatanKotor,
      r.potonganTidakAbsenPulang,
      r.potonganTidakHadir,
      r.potonganCutiIzinSakit,
      r.potonganTerlambat,
      r.potonganKasbon,
      r.totalPotongan,
      r.gajiBersih,
      r.isProrataKaryawanBaru
        ? `Prorata · Join ${r.tglBergabung || '-'} · Pra-Join: ${r.praJoinLabel || `${r.totalHariBelumBergabung} hari`}`
        : r.tglBergabung
        ? `Penuh (Join ${r.tglBergabung})`
        : 'Penuh',
    ]);
  });

  sheetData.push([
    '',
    '',
    'TOTAL KESELURUHAN',
    '',
    totals.totalJadwalKerja,
    totals.totalHadir,
    totals.totalHariDibayar,
    totals.totalTidakAbsenPulang,
    totals.totalHariCutiIzinSakit,
    totals.totalTidakHadirTanpaAbsen,
    totals.totalTerlambat,
    totals.totalHariTerlambatDipotong,
    totals.totalJamLembur,
    '',
    totals.totalGajiPokok,
    totals.totalTunjangan,
    totals.totalUangLembur,
    totals.totalPendapatanKotor,
    totals.totalPotonganTidakAbsenPulang,
    totals.totalPotonganTidakHadir,
    totals.totalPotonganCutiIzinSakit,
    totals.totalPotonganTerlambat,
    totals.totalPotonganKasbon,
    totals.totalPotongan,
    totals.totalGajiBersih,
    '',
  ]);

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 24 },
    { wch: 14 },
    { wch: 12 },
    { wch: 13 },
    { wch: 13 },
    { wch: 15 },
    { wch: 14 },
    { wch: 15 },
    { wch: 18 },
    { wch: 14 },
    { wch: 15 },
    { wch: 12 },
    { wch: 16 },
    { wch: 15 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 15 },
    { wch: 18 },
    { wch: 26 },
    { wch: 36 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, `Gaji ${period.monthKey}`);

  // Worksheet 2: Rincian Ketidakhadiran & Denda Absensi
  const detailRows: any[][] = [
    [`RINCIAN KETIDAKHADIRAN & DENDA ABSENSI — PERIODE ${period.label.toUpperCase()}`],
    [],
    [
      'NIK',
      'Nama Karyawan',
      'Tanggal',
      'Shift Jadwal',
      'Kategori',
      'Jam Masuk',
      'Jam Pulang',
      'Gaji Harian',
      'Potongan (Rp)',
      'Keterangan',
    ],
  ];
  rows.forEach((r) => {
    r.detailTidakHadirItems.forEach((d) => {
      detailRows.push([
        r.nik,
        r.nama,
        d.tanggal,
        d.shiftJadwal,
        d.statusLabel,
        d.jamMasuk || '-',
        d.jamPulang || '-',
        d.dibayarGajiHarian ? 'Dibayar' : 'Tidak Dibayar',
        d.potonganNominal,
        d.alasan,
      ]);
    });
  });
  const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 12 },
    { wch: 24 },
    { wch: 13 },
    { wch: 12 },
    { wch: 26 },
    { wch: 11 },
    { wch: 11 },
    { wch: 14 },
    { wch: 15 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian Ketidakhadiran');

  const filename = `Kalkulasi_Gaji_${period.monthKey}_${period.startDate}_sd_${period.endDate}.xlsx`;
  XLSX.writeFile(wb, filename);
}
