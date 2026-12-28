import {
  LemburRecord,
  MasterShiftRecord,
  PerijinanCutiRecord,
  PresensiRecord,
  RosterShiftRecord,
} from '../types';

export const MAX_LEMBUR_DURATION_HOURS = 12;
export const MIN_LEMBUR_UNCOUNTED_MINUTES = 30;
export const MIN_LEMBUR_DURATION_MINUTES = 30;
export const MAX_BREAK_OVERTIME_MINUTES = 60;
export const BACKDATE_WARNING_DAYS = 3;
export const MAX_SELF_BACKDATE_DAYS = 31;
export const LEMBUR_ISTIRAHAT_TAG = '[LEMBUR ISTIRAHAT]';

export interface PublishedPeriodLockInfo {
  monthKey: string;
  label: string;
  startDate: string;
  endDate: string;
  publishedNiks?: string[];
}

export type HrValidationBlockCode =
  | 'INVALID_TIME_FORMAT'
  | 'INVALID_LEMBUR_DURATION'
  | 'OVERLAP_EXISTING_LEMBUR'
  | 'OVERLAP_WORK_SHIFT'
  | 'INVALID_BREAK_OVERTIME'
  | 'CONFLICT_ACTIVE_CUTI'
  | 'PUBLISHED_PAYROLL_LOCKED'
  | 'BACKDATE_LIMIT_EXCEEDED'
  | 'INVALID_CUTI_RANGE'
  | 'OVERLAP_EXISTING_CUTI'
  | 'CONFLICT_ACTIVE_LEMBUR';

export interface HrValidationIssue {
  code:
    | HrValidationBlockCode
    | 'NO_PRESENSI_WARNING'
    | 'OUTSIDE_PRESENSI_WINDOW'
    | 'UNSCHEDULED_SHIFT_INFO'
    | 'BACKDATE_WARNING'
    | 'BREAK_OVERTIME_APPROVAL_INFO';
  severity: 'error' | 'warning' | 'info';
  title: string;
  message: string;
  suggestion?: string;
}

export interface HrValidationResult {
  valid: boolean;
  errors: HrValidationIssue[];
  warnings: HrValidationIssue[];
  computedDurationHours: number;
  shiftLabel?: string;
  shiftWindowLabel?: string;
  /** True bila jam yang diinput memenuhi syarat untuk dialihkan ke Mode Lembur Jam Istirahat (<= 1 jam & penuh di dalam shift) */
  canUseBreakOvertimeMode?: boolean;
  /** True bila pengajuan sedang menggunakan Mode Lembur Jam Istirahat yang sah */
  isApprovedBreakOvertimeEligible?: boolean;
}

export function normalizeTimeToHHMM(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = String(raw).trim().replace(/\./g, ':');
  const m = cleaned.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseTimeToMinutes(raw?: string | null): number | null {
  const norm = normalizeTimeToHHMM(raw);
  if (!norm) return null;
  const [hh, mm] = norm.split(':').map(Number);
  return hh * 60 + mm;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const mod = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(mod / 60);
  const mm = mod % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Deteksi apakah deskripsi lembur memiliki penanda resmi [LEMBUR ISTIRAHAT].
 */
export function isBreakOvertimeDescription(desc?: string | null): boolean {
  return /^\s*\[lembur\s+istirahat\]/i.test(String(desc || ''));
}

/**
 * Tambah atau bersihkan prefix [LEMBUR ISTIRAHAT] tanpa pernah menggandakan tag.
 */
export function formatBreakOvertimeDescription(desc: string, isBreakOvertime: boolean): string {
  const stripped = String(desc || '').replace(/^\s*\[lembur\s+istirahat\]\s*/i, '').trim();
  if (!isBreakOvertime) return stripped;
  return stripped ? `${LEMBUR_ISTIRAHAT_TAG} ${stripped}` : LEMBUR_ISTIRAHAT_TAG;
}

/**
 * Petakan tanggal kalender (YYYY-MM-DD) ke monthKey siklus gaji 26–25.
 * Contoh: 2026-10-26..2026-11-25 -> '2026-11'; 2026-12-26 -> '2027-01'.
 */
export function getPayrollMonthKeyForDate(isoDate?: string | null): string {
  const clean = String(isoDate || '').trim();
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  let year = Number(m[1]);
  let month = Number(m[2]);
  const day = Number(m[3]);
  if (day >= 26) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Cek apakah tanggal (atau rentang tanggal) masuk periode gaji yang Slip Gajinya SUDAH di-Publish untuk karyawan terkait.
 */
export function findLockedPublishedPeriod(
  nik: string,
  startDate: string,
  endDate?: string,
  publishedPeriods?: Record<string, PublishedPeriodLockInfo> | null
): PublishedPeriodLockInfo | null {
  if (!publishedPeriods || !startDate) return null;
  const cleanNik = (nik || '').trim().toUpperCase();
  const effEnd = (endDate || startDate).trim();
  const periods = Object.values(publishedPeriods);

  for (const meta of periods) {
    if (!meta || !meta.startDate || !meta.endDate) continue;
    const overlapsRange = startDate <= meta.endDate && effEnd >= meta.startDate;
    if (!overlapsRange) continue;

    // Jika publishedNiks tersedia, kunci khusus karyawan yang slip-nya sudah terbit
    if (Array.isArray(meta.publishedNiks) && meta.publishedNiks.length > 0) {
      if (!cleanNik || meta.publishedNiks.some((n) => String(n).trim().toUpperCase() === cleanNik)) {
        return meta;
      }
    }
  }
  return null;
}

function getDaysBeforeToday(isoDate: string, todayIso?: string): number {
  const ref = todayIso || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || !/^\d{4}-\d{2}-\d{2}$/.test(ref)) return 0;
  const d1 = new Date(`${isoDate}T00:00:00Z`).getTime();
  const d2 = new Date(`${ref}T00:00:00Z`).getTime();
  return Math.floor((d2 - d1) / (1000 * 60 * 60 * 24));
}

/**
 * Hitung durasi jam lembur aktual dengan pembulatan 2 desimal (misal 0.5 jam, 1.5 jam, 2 jam).
 * Mengembalikan 0 jika jam mulai === jam selesai atau format tidak valid.
 */
export function calculateLemburDurationHours(jamMulai?: string | null, jamSelesai?: string | null): number {
  const s = parseTimeToMinutes(jamMulai);
  const e = parseTimeToMinutes(jamSelesai);
  if (s === null || e === null || s === e) return 0;
  let diff = e - s;
  if (diff < 0) diff += 1440;
  return Math.round((diff / 60) * 100) / 100;
}

/**
 * Aturan pembulatan durasi lembur untuk kalkulasi gaji:
 * - Sisa menit >= 30 dibulatkan ke atas menjadi +1 jam (mis. 30–59 mnt -> 1 jam, 1j 30m -> 2 jam).
 * - Sisa menit < 30 dihitung 0 (mis. 0–29 mnt -> 0 jam, 1j 29m -> 1 jam).
 */
export function roundLemburMinutesToHours(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.floor((Math.round(minutes) + 30) / 60);
}

/**
 * Pembulatan durasi jam lembur (desimal) menjadi jam bulat sesuai aturan payroll.
 */
export function roundLemburDurationHours(rawHours: number): number {
  if (!Number.isFinite(rawHours) || rawHours <= 0) return 0;
  return roundLemburMinutesToHours(Math.round(rawHours * 60));
}

/**
 * Kembalikan rentang menit [startMin, endMin] dengan endMin > startMin (mendukung lintas tengah malam).
 */
export function toNormalizedTimeInterval(jamMulai?: string | null, jamSelesai?: string | null): [number, number] | null {
  const s = parseTimeToMinutes(jamMulai);
  const e = parseTimeToMinutes(jamSelesai);
  if (s === null || e === null || s === e) return null;
  return [s, e <= s ? e + 1440 : e];
}

/**
 * Cek apakah dua interval waktu beririsan (menyentuh tepat di batas akhir == awal BUKAN irisan).
 * Menangani kasus lintas tengah malam (shift +1440) secara akurat.
 */
export function getIntervalsOverlapMinutes(
  a: [number, number],
  b: [number, number]
): { overlapMinutes: number; overlapStart: number; overlapEnd: number } | null {
  const shifts = [0, 1440, -1440];
  for (const offset of shifts) {
    const bStart = b[0] + offset;
    const bEnd = b[1] + offset;
    const start = Math.max(a[0], bStart);
    const end = Math.min(a[1], bEnd);
    if (start < end) {
      return {
        overlapMinutes: end - start,
        overlapStart: start,
        overlapEnd: end,
      };
    }
  }
  return null;
}

/**
 * Cek apakah interval lembur sepenuhnya berada di dalam interval jam kerja shift
 * dan berdurasi <= MAX_BREAK_OVERTIME_MINUTES (60 menit).
 */
export function isEligibleBreakOvertimeInterval(
  lemburInterval: [number, number],
  shiftInterval: [number, number]
): boolean {
  const durationMin = lemburInterval[1] - lemburInterval[0];
  if (durationMin <= 0 || durationMin > MAX_BREAK_OVERTIME_MINUTES) return false;
  return lemburInterval[0] >= shiftInterval[0] && lemburInterval[1] <= shiftInterval[1];
}

export function isShiftOffOrLeaveLabel(shiftName?: string | null): { isOff: boolean; isLeave: boolean } {
  const low = (shiftName || '').trim().toLowerCase();
  if (!low || low === 'belum dijadwalkan') return { isOff: false, isLeave: false };
  const isLeave =
    low.includes('cuti') ||
    low.includes('sakit') ||
    low.includes('izin') ||
    low.includes('ijin');
  const isOff =
    !isLeave &&
    (low === 'off' ||
      low.includes('libur') ||
      low.includes('day off') ||
      low.includes('tanggal merah') ||
      low.includes('off '));
  return { isOff, isLeave };
}

/**
 * Resolusi jam kerja shift karyawan pada tanggal tertentu:
 * Prioritas: roster_shift -> master_shift (by roster.shift / presensi.shift) -> fallback standar WMS.
 */
export function resolveWorkShiftWindow(params: {
  roster?: RosterShiftRecord | null;
  presensi?: PresensiRecord | null;
  masterShifts?: MasterShiftRecord[];
  shiftNameOverride?: string | null;
}): {
  shiftName: string;
  isOff: boolean;
  isLeave: boolean;
  interval: [number, number] | null;
  windowLabel: string;
} {
  const { roster, presensi, masterShifts = [], shiftNameOverride } = params;
  const rawShift = (shiftNameOverride || roster?.shift || presensi?.shift || '').trim();
  if (!rawShift) {
    return { shiftName: 'Belum Dijadwalkan', isOff: false, isLeave: false, interval: null, windowLabel: '' };
  }

  const { isOff, isLeave } = isShiftOffOrLeaveLabel(rawShift);
  if (isOff || isLeave) {
    return { shiftName: rawShift, isOff, isLeave, interval: null, windowLabel: '' };
  }

  const ms = masterShifts.find(
    (m) => (m.nama_shift || '').trim().toUpperCase() === rawShift.toUpperCase()
  );

  let startStr = normalizeTimeToHHMM(roster?.jam_masuk || ms?.jam_masuk);
  let endStr = normalizeTimeToHHMM(roster?.jam_pulang || ms?.jam_pulang);

  // Fallback standar WMS bila master_shift / jam roster belum terisi
  if (!startStr || !endStr) {
    const low = rawShift.toLowerCase();
    if (low.includes('shift 1') || low === 's1') {
      startStr = '08:00';
      endStr = '17:00';
    } else if (low.includes('shift 2') || low === 's2') {
      startStr = '09:00';
      endStr = '18:00';
    } else if (low.includes('shift 3b') || low.includes('11:00')) {
      startStr = '11:00';
      endStr = '20:00';
    } else if (low.includes('shift 3a') || low.includes('shift 3') || low === 's3' || low.includes('12:00')) {
      startStr = '12:00';
      endStr = '21:00';
    }
  }

  const interval = startStr && endStr ? toNormalizedTimeInterval(startStr, endStr) : null;
  return {
    shiftName: rawShift,
    isOff: false,
    isLeave: false,
    interval,
    windowLabel: startStr && endStr ? `${startStr}–${endStr}` : '',
  };
}

export function isActiveRequestStatus(status?: string | null): boolean {
  const low = (status || '').trim().toLowerCase();
  return low !== 'ditolak' && low !== 'dibatalkan';
}

export function isFullDayLeaveJenis(jenis?: string | null): boolean {
  const low = (jenis || '').trim().toLowerCase();
  return !low.includes('pulang cepat') && !low.includes('pulang awal');
}

/**
 * Validasi menyeluruh pengajuan / edit Lembur (0 byte egress saat memakai state memori):
 * 1. Format & durasi valid (> 0 jam dan <= 12 jam per pengajuan)
 * 2. Kunci periode tutup buku: tolak jika Slip Gaji periode tanggal tersebut sudah di-Publish
 * 3. Batas mundur pengajuan mandiri (> 31 hari ditolak; > 3 hari muncul peringatan H+N)
 * 4. Tolak duplikat atau jam beririsan dengan lembur aktif di tanggal sama
 * 5. Tolak lembur di tanggal Cuti / Izin / Sakit aktif (Diajukan / Disetujui)
 * 6. Tolak lembur yang menabrak jam kerja shift reguler, KECUALI menggunakan Mode Khusus
 *    "Lembur Jam Istirahat" yang ketat (maks. 1 jam & sepenuhnya berada di dalam jam kerja shift -> masuk approval Atasan)
 * 7. Peringatan non-blocking jika belum ada presensi atau jam lembur melewati tap absen aktual
 */
export function validateLemburSubmission(params: {
  nik: string;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  excludeLemburId?: string;
  existingLemburList: LemburRecord[];
  existingCutiList?: PerijinanCutiRecord[];
  roster?: RosterShiftRecord | null;
  presensi?: PresensiRecord | null;
  masterShifts?: MasterShiftRecord[];
  /** True bila pengajuan memakai opsi khusus Lembur Jam Istirahat (atau deskripsi bertag [LEMBUR ISTIRAHAT]) */
  isBreakOvertime?: boolean;
  deskripsi?: string;
  /** Indeks periode slip gaji yang sudah di-Publish untuk kunci tutup buku */
  publishedPeriods?: Record<string, PublishedPeriodLockInfo> | null;
  /** True bila aksi dilakukan oleh Admin di layar Approval/Edit (melonggarkan batas 31 hari backdate saja) */
  isAdminAction?: boolean;
  /** Opsional override tanggal hari ini (YYYY-MM-DD) untuk pengujian deterministik */
  todayIso?: string;
}): HrValidationResult {
  const {
    nik,
    tanggal,
    jamMulai,
    jamSelesai,
    excludeLemburId,
    existingLemburList,
    existingCutiList = [],
    roster,
    presensi,
    masterShifts = [],
    isBreakOvertime: isBreakFlag,
    deskripsi,
    publishedPeriods,
    isAdminAction = false,
    todayIso,
  } = params;

  const isBreakMode = Boolean(isBreakFlag || isBreakOvertimeDescription(deskripsi));
  const errors: HrValidationIssue[] = [];
  const warnings: HrValidationIssue[] = [];
  const cleanNik = (nik || '').trim().toUpperCase();
  const cleanDate = (tanggal || '').trim();
  const startNorm = normalizeTimeToHHMM(jamMulai);
  const endNorm = normalizeTimeToHHMM(jamSelesai);
  const rawDurationHours = calculateLemburDurationHours(startNorm, endNorm);
  const newInterval = toNormalizedTimeInterval(startNorm, endNorm);
  const shiftResolved = resolveWorkShiftWindow({ roster, presensi, masterShifts });
  const durationMinutes = newInterval ? newInterval[1] - newInterval[0] : Math.round(rawDurationHours * 60);
  const durationHours = roundLemburMinutesToHours(durationMinutes);

  let canUseBreakOvertimeMode = false;
  let isApprovedBreakOvertimeEligible = false;

  // 1. Validasi format & durasi
  if (!cleanDate || !startNorm || !endNorm || !newInterval) {
    errors.push({
      code: 'INVALID_TIME_FORMAT',
      severity: 'error',
      title: 'Jam Lembur Tidak Valid',
      message: 'Tanggal, Jam Mulai, dan Jam Selesai wajib diisi dan tidak boleh sama.',
    });
    return {
      valid: false,
      errors,
      warnings,
      computedDurationHours: 0,
      shiftLabel: shiftResolved.shiftName,
      shiftWindowLabel: shiftResolved.windowLabel,
    };
  }

  if (rawDurationHours <= 0 || rawDurationHours > MAX_LEMBUR_DURATION_HOURS) {
    errors.push({
      code: 'INVALID_LEMBUR_DURATION',
      severity: 'error',
      title: 'Durasi Lembur Tidak Wajar',
      message:
        rawDurationHours > MAX_LEMBUR_DURATION_HOURS
          ? `Durasi lembur ${rawDurationHours} jam melebihi batas maksimal ${MAX_LEMBUR_DURATION_HOURS} jam per pengajuan. Pastikan Jam Mulai dan Jam Selesai tidak terbalik.`
          : 'Durasi lembur harus lebih dari 0 jam.',
    });
  } else if (durationMinutes < MIN_LEMBUR_DURATION_MINUTES) {
    errors.push({
      code: 'INVALID_LEMBUR_DURATION',
      severity: 'error',
      title: `Lembur Di Bawah ${MIN_LEMBUR_DURATION_MINUTES} Menit (Dihitung 0 Jam)`,
      message: `Durasi lembur ${durationMinutes} menit dihitung 0 jam (di bawah ${MIN_LEMBUR_DURATION_MINUTES} menit). Lembur 30 menit ke atas dibulatkan menjadi 1 jam penuh.`,
    });
  }

  // 2. Kunci Tutup Buku: tolak jika periode gaji sudah di-Publish
  const lockedPeriod = findLockedPublishedPeriod(cleanNik, cleanDate, cleanDate, publishedPeriods);
  if (lockedPeriod) {
    errors.push({
      code: 'PUBLISHED_PAYROLL_LOCKED',
      severity: 'error',
      title: `Periode Gaji ${lockedPeriod.label} Sudah Tutup Buku`,
      message: `Slip gaji periode ${lockedPeriod.label} (${lockedPeriod.startDate} s/d ${lockedPeriod.endDate}) sudah di-Publish sehingga data lembur pada tanggal ${cleanDate} dikunci.`,
      suggestion: isAdminAction
        ? 'Batalkan Publish Slip Gaji periode ini terlebih dahulu di menu Rekap & Gaji bila perlu revisi.'
        : 'Hubungi HR/Admin apabila perlu penyesuaian pada periode gaji yang sudah di-Publish.',
    });
  }

  // 3. Batas Mundur Pengajuan (Backdate Guard)
  const daysBack = getDaysBeforeToday(cleanDate, todayIso);
  if (!isAdminAction && daysBack > MAX_SELF_BACKDATE_DAYS) {
    errors.push({
      code: 'BACKDATE_LIMIT_EXCEEDED',
      severity: 'error',
      title: `Pengajuan Terlalu Lampau (H+${daysBack})`,
      message: `Pengajuan lembur mandiri maksimal ${MAX_SELF_BACKDATE_DAYS} hari ke belakang dari hari ini.`,
      suggestion: 'Hubungi HR/Admin jika memang perlu koreksi data lembur periode lama.',
    });
  } else if (daysBack > BACKDATE_WARNING_DAYS) {
    warnings.push({
      code: 'BACKDATE_WARNING',
      severity: 'warning',
      title: `Pengajuan Susulan (H+${daysBack})`,
      message: `Tanggal lembur ${cleanDate} mundur ${daysBack} hari dari hari ini. Sertakan keterangan/bukti kerja yang jelas untuk verifikasi Atasan.`,
    });
  }

  // 4. Tolak duplikat / irisan dengan lembur aktif lain pada tanggal sama
  const sameDayActiveLembur = existingLemburList.filter((l) => {
    if (excludeLemburId && String(l.id) === String(excludeLemburId)) return false;
    if ((l.nik || '').trim().toUpperCase() !== cleanNik) return false;
    if ((l.tanggal || '').trim() !== cleanDate) return false;
    return isActiveRequestStatus(l.status);
  });

  for (const existing of sameDayActiveLembur) {
    const exInterval = toNormalizedTimeInterval(existing.jam_mulai, existing.jam_selesai);
    if (!exInterval) continue;
    const overlap = getIntervalsOverlapMinutes(newInterval, exInterval);
    if (overlap) {
      const exStart = normalizeTimeToHHMM(existing.jam_mulai);
      const exEnd = normalizeTimeToHHMM(existing.jam_selesai);
      const isExactSame = exStart === startNorm && exEnd === endNorm;
      errors.push({
        code: 'OVERLAP_EXISTING_LEMBUR',
        severity: 'error',
        title: isExactSame ? 'Pengajuan Lembur Duplikat' : 'Jam Lembur Bentrok dengan Pengajuan Lain',
        message: isExactSame
          ? `Sudah ada pengajuan lembur di tanggal ${cleanDate} pukul ${exStart}–${exEnd} (status: ${existing.status}). Tidak boleh mengisi 2x di tanggal & jam yang sama.`
          : `Jam lembur ${startNorm}–${endNorm} beririsan dengan lembur yang sudah ada pada ${cleanDate} pukul ${exStart}–${exEnd} (status: ${existing.status}).`,
        suggestion: 'Gunakan jam di luar rentang lembur yang sudah diajukan, atau edit pengajuan sebelumnya.',
      });
      break;
    }
  }

  // 5. Tolak lembur pada tanggal Cuti / Izin / Sakit aktif
  const activeCutiHit = existingCutiList.find((c) => {
    if ((c.nik || '').trim().toUpperCase() !== cleanNik) return false;
    if (!isActiveRequestStatus(c.status)) return false;
    if (!isFullDayLeaveJenis(c.jenis)) return false;
    return cleanDate >= (c.tgl_mulai || '') && cleanDate <= (c.tgl_selesai || '');
  });

  if (activeCutiHit) {
    errors.push({
      code: 'CONFLICT_ACTIVE_CUTI',
      severity: 'error',
      title: `Konflik dengan ${activeCutiHit.jenis || 'Cuti/Izin'}`,
      message: `Pada tanggal ${cleanDate} terdapat pengajuan ${activeCutiHit.jenis} (${activeCutiHit.tgl_mulai} s/d ${activeCutiHit.tgl_selesai}, status: ${activeCutiHit.status}). Lembur tidak bisa diajukan di hari Cuti/Izin/Sakit.`,
      suggestion: 'Batalkan pengajuan cuti/izin terlebih dahulu bila karyawan batal cuti dan masuk bekerja.',
    });
  } else if (shiftResolved.isLeave) {
    errors.push({
      code: 'CONFLICT_ACTIVE_CUTI',
      severity: 'error',
      title: `Jadwal Roster Berstatus ${shiftResolved.shiftName}`,
      message: `Jadwal roster tanggal ${cleanDate} tercatat "${shiftResolved.shiftName}", sehingga pengajuan lembur ditolak.`,
      suggestion: 'Sesuaikan jadwal roster terlebih dahulu bila karyawan memang masuk kerja.',
    });
  }

  // 6. Tolak lembur yang menabrak jam kerja shift reguler (dengan pengecualian ketat Mode Lembur Jam Istirahat <= 1 jam)
  if (shiftResolved.interval && !shiftResolved.isOff && !shiftResolved.isLeave) {
    const workOverlap = getIntervalsOverlapMinutes(newInterval, shiftResolved.interval);
    const eligibleBreak = isEligibleBreakOvertimeInterval(newInterval, shiftResolved.interval);

    if (workOverlap) {
      const workStartStr = formatMinutesToHHMM(shiftResolved.interval[0]);
      const workEndStr = formatMinutesToHHMM(shiftResolved.interval[1]);
      const ovStartStr = formatMinutesToHHMM(workOverlap.overlapStart);
      const ovEndStr = formatMinutesToHHMM(workOverlap.overlapEnd);

      if (isBreakMode) {
        if (eligibleBreak) {
          isApprovedBreakOvertimeEligible = true;
          warnings.push({
            code: 'BREAK_OVERTIME_APPROVAL_INFO',
            severity: 'info',
            title: 'Lembur Jam Istirahat (Khusus Persetujuan Atasan)',
            message: `Durasi aktual ${durationMinutes} menit (${startNorm}–${endNorm}, dihitung ${durationHours} jam) berada di jam kerja ${shiftResolved.shiftName} dan ditandai sebagai Lembur Jam Istirahat untuk ditinjau Atasan.`,
          });
        } else {
          const durationMin = newInterval[1] - newInterval[0];
          errors.push({
            code: 'INVALID_BREAK_OVERTIME',
            severity: 'error',
            title: 'Tidak Memenuhi Syarat Lembur Jam Istirahat',
            message:
              durationMin > MAX_BREAK_OVERTIME_MINUTES
                ? `Mode Lembur Jam Istirahat maksimal 1 jam (60 menit). Input ${startNorm}–${endNorm} berdurasi ${rawDurationHours} jam sehingga tetap ditolak.`
                : `Lembur Jam Istirahat (${startNorm}–${endNorm}) harus berada penuh di dalam rentang jam kerja ${shiftResolved.shiftName} (${workStartStr}–${workEndStr}) dan maksimal 1 jam.`,
            suggestion: `Gunakan maksimal 1 jam di dalam shift (mis. 12:00–13:00), atau matikan mode istirahat dan ajukan sebelum ${workStartStr} / sesudah ${workEndStr}.`,
          });
        }
      } else {
        canUseBreakOvertimeMode = eligibleBreak;
        errors.push({
          code: 'OVERLAP_WORK_SHIFT',
          severity: 'error',
          title: `Lembur Menabrak Jam Kerja (${shiftResolved.shiftName})`,
          message: `Jam lembur ${startNorm}–${endNorm} beririsan ${workOverlap.overlapMinutes} menit (${ovStartStr}–${ovEndStr}) dengan jam kerja ${shiftResolved.shiftName} (${workStartStr}–${workEndStr}).`,
          suggestion: eligibleBreak
            ? `Jika ini Lembur Jam Istirahat (maks. 1 jam), centang opsi "Lembur Jam Istirahat" agar masuk persetujuan Atasan; atau ajukan sebelum ${workStartStr} / sesudah ${workEndStr}.`
            : `Ajukan lembur sebelum jam kerja (maks. selesai ${workStartStr}) atau sesudah jam kerja (mulai ${workEndStr}).`,
        });
      }
    } else if (isBreakMode) {
      // User mencentang Mode Lembur Istirahat padahal jam lembur sudah di luar jam kerja shift
      warnings.push({
        code: 'BREAK_OVERTIME_APPROVAL_INFO',
        severity: 'info',
        title: 'Jam Sudah di Luar Jam Kerja Shift',
        message: `Jam ${startNorm}–${endNorm} berada di luar jam kerja ${shiftResolved.shiftName} (${shiftResolved.windowLabel}), sehingga dapat diajukan sebagai lembur reguler biasa.`,
      });
    }
  } else if (!shiftResolved.isOff && !shiftResolved.isLeave && !shiftResolved.interval) {
    warnings.push({
      code: 'UNSCHEDULED_SHIFT_INFO',
      severity: 'info',
      title: 'Jadwal Shift Belum Diatur',
      message: `Roster tanggal ${cleanDate} belum dijadwalkan. Pastikan jam lembur tidak masuk jam kerja shift.`,
    });
  }

  // 7. Peringatan non-blocking terhadap data presensi aktual (bantu HR saat verifikasi)
  const todayStr = todayIso || new Date().toISOString().slice(0, 10);
  if (cleanDate <= todayStr) {
    const tapIn = parseTimeToMinutes(presensi?.jam_masuk);
    const tapOut = parseTimeToMinutes(presensi?.jam_pulang);
    if (!presensi || tapIn === null) {
      warnings.push({
        code: 'NO_PRESENSI_WARNING',
        severity: 'warning',
        title: 'Belum Ada Data Presensi',
        message: `Belum ditemukan absen datang pada ${cleanDate}. Admin perlu memverifikasi bukti kerja saat approval.`,
      });
    } else {
      const [lemStart, lemEnd] = newInterval;
      const TOLERANCE_MIN = 15;
      if (lemStart + TOLERANCE_MIN < tapIn && lemEnd <= (shiftResolved.interval?.[0] ?? 1440)) {
        warnings.push({
          code: 'OUTSIDE_PRESENSI_WINDOW',
          severity: 'warning',
          title: 'Jam Lembur Lebih Awal dari Absen Datang',
          message: `Lembur mulai ${startNorm}, sedangkan absen datang tercatat pukul ${formatMinutesToHHMM(tapIn)}.`,
        });
      }
      if (tapOut !== null) {
        const effTapOut = tapOut < tapIn ? tapOut + 1440 : tapOut;
        if (lemEnd > effTapOut + TOLERANCE_MIN) {
          warnings.push({
            code: 'OUTSIDE_PRESENSI_WINDOW',
            severity: 'warning',
            title: 'Jam Lembur Melewati Absen Pulang',
            message: `Lembur selesai ${endNorm}, sedangkan absen pulang tercatat pukul ${formatMinutesToHHMM(tapOut)}.`,
          });
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    computedDurationHours: durationHours,
    shiftLabel: shiftResolved.shiftName,
    shiftWindowLabel: shiftResolved.windowLabel,
    canUseBreakOvertimeMode,
    isApprovedBreakOvertimeEligible,
  };
}

/**
 * Validasi pengajuan / edit Cuti, Izin, atau Sakit:
 * 1. Tolak tanggal selesai < tanggal mulai
 * 2. Kunci periode tutup buku: tolak jika rentang masuk periode gaji yang sudah di-Publish
 * 3. Tolak rentang tanggal yang beririsan dengan pengajuan cuti/izin/sakit aktif lain
 * 4. Tolak cuti/izin penuh pada tanggal yang sudah memiliki lembur aktif (Diajukan / Disetujui)
 */
export function validateCutiSubmission(params: {
  nik: string;
  jenis: string;
  tglMulai: string;
  tglSelesai: string;
  excludeCutiId?: string;
  existingCutiList: PerijinanCutiRecord[];
  existingLemburList?: LemburRecord[];
  publishedPeriods?: Record<string, PublishedPeriodLockInfo> | null;
  isAdminAction?: boolean;
}): HrValidationResult {
  const {
    nik,
    jenis,
    tglMulai,
    tglSelesai,
    excludeCutiId,
    existingCutiList,
    existingLemburList = [],
    publishedPeriods,
    isAdminAction = false,
  } = params;

  const errors: HrValidationIssue[] = [];
  const warnings: HrValidationIssue[] = [];
  const cleanNik = (nik || '').trim().toUpperCase();
  const start = (tglMulai || '').trim();
  const end = (tglSelesai || start).trim();
  const fullDay = isFullDayLeaveJenis(jenis);

  if (!start || !end || end < start) {
    errors.push({
      code: 'INVALID_CUTI_RANGE',
      severity: 'error',
      title: 'Rentang Tanggal Tidak Valid',
      message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
    });
    return { valid: false, errors, warnings, computedDurationHours: 0 };
  }

  const lockedPeriod = findLockedPublishedPeriod(cleanNik, start, end, publishedPeriods);
  if (lockedPeriod) {
    errors.push({
      code: 'PUBLISHED_PAYROLL_LOCKED',
      severity: 'error',
      title: `Periode Gaji ${lockedPeriod.label} Sudah Tutup Buku`,
      message: `Slip gaji periode ${lockedPeriod.label} (${lockedPeriod.startDate} s/d ${lockedPeriod.endDate}) sudah di-Publish sehingga data cuti/izin pada tanggal tersebut dikunci.`,
      suggestion: isAdminAction
        ? 'Batalkan Publish Slip Gaji periode ini terlebih dahulu di menu Rekap & Gaji bila perlu revisi.'
        : 'Hubungi HR/Admin apabila perlu penyesuaian pada periode gaji yang sudah di-Publish.',
    });
  }

  if (fullDay) {
    const overlapCuti = existingCutiList.find((c) => {
      if (excludeCutiId && String(c.id) === String(excludeCutiId)) return false;
      if ((c.nik || '').trim().toUpperCase() !== cleanNik) return false;
      if (!isActiveRequestStatus(c.status)) return false;
      if (!isFullDayLeaveJenis(c.jenis)) return false;
      return start <= (c.tgl_selesai || c.tgl_mulai) && end >= (c.tgl_mulai || '');
    });

    if (overlapCuti) {
      errors.push({
        code: 'OVERLAP_EXISTING_CUTI',
        severity: 'error',
        title: 'Tanggal Cuti/Izin Bentrok',
        message: `Sudah ada pengajuan ${overlapCuti.jenis} pada ${overlapCuti.tgl_mulai} s/d ${overlapCuti.tgl_selesai} (status: ${overlapCuti.status}).`,
        suggestion: 'Batalkan atau ubah pengajuan sebelumnya jika ingin mengganti tanggal cuti/izin.',
      });
    }

    const overlapLembur = existingLemburList.find((l) => {
      if ((l.nik || '').trim().toUpperCase() !== cleanNik) return false;
      if (!isActiveRequestStatus(l.status)) return false;
      return (l.tanggal || '') >= start && (l.tanggal || '') <= end;
    });

    if (overlapLembur) {
      errors.push({
        code: 'CONFLICT_ACTIVE_LEMBUR',
        severity: 'error',
        title: 'Konflik dengan Pengajuan Lembur Aktif',
        message: `Pada ${overlapLembur.tanggal} sudah ada pengajuan lembur ${normalizeTimeToHHMM(overlapLembur.jam_mulai)}–${normalizeTimeToHHMM(overlapLembur.jam_selesai)} (status: ${overlapLembur.status}).`,
        suggestion: 'Hapus/tolak lembur pada tanggal tersebut terlebih dahulu sebelum mengajukan cuti/izin.',
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    computedDurationHours: 0,
  };
}
