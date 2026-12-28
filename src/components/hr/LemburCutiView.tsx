import React, { useState, useEffect } from 'react';
import {
  Clock,
  Calendar,
  Zap,
  Palmtree,
  Users,
  PlusCircle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Send,
  RotateCcw,
  Edit2,
  Trash2,
  Filter,
  Search,
  ArrowUpDown,
  Check,
  X,
} from 'lucide-react';
import {
  UserSession,
  LemburRecord,
  PerijinanCutiRecord,
  PresensiRecord,
  RosterShiftRecord,
  MasterShiftRecord,
  IzinPulangAwalRecord,
} from '../../types';
import { HrApprovalView } from './HrApprovalView';
import { MobileExpandingTabs, type ExpandingTabItem } from '../common/MobileExpandingTabs';
import { getSavedModuleSubTab, saveModuleSubTab } from '../../utils/workspaceState';
import { ShieldCheck, History } from 'lucide-react';
import { hasPermission, isSuperadmin } from '../../services/permissions';
import {
  fetchLemburRecords,
  submitLemburRecord,
  fetchCutiRecords,
  submitCutiRecord,
  deleteLemburRecord,
  deleteCutiRecord,
  cancelCutiRecord,
  updateCutiStatus,
  updateCutiRecord,
  upsertRosterShiftForCuti,
  removeRosterShiftForCuti,
  fetchPresensiRange,
  fetchRosterShiftList,
  fetchMasterShiftList,
  fetchIzinPulangAwalList,
  submitIzinPulangAwalRecord,
  updateIzinPulangAwalStatus,
} from '../../services/supabase';
import { playSuccessBeep, playErrorBeep } from '../../services/audio';
import { getUserPersonName, getUserNik } from '../../utils/userResolver';
import {
  fetchPublishedPayslipIndex,
  type PublishedPayslipPeriodMeta,
} from '../../services/hrPayslipService';
import {
  calculateLemburDurationHours,
  findLockedPublishedPeriod,
  formatBreakOvertimeDescription,
  isBreakOvertimeDescription,
  roundLemburDurationHours,
  validateLemburSubmission,
  validateCutiSubmission,
} from '../../utils/hrValidationUtils';

interface LemburCutiViewProps {
  session: UserSession | null;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const LemburCutiView: React.FC<LemburCutiViewProps> = ({ session, onShowToast }) => {
  const canApprove = isSuperadmin(session) || session?.role === 'Super Admin' || session?.role === 'Manager' || hasPermission(session, 'menu_hr_approval');
  const [activeTab, setActiveTab] = useState<'approval' | 'lembur' | 'cuti' | 'team_cuti'>(() => {
    const allowed: Array<'approval' | 'lembur' | 'cuti' | 'team_cuti'> = ['lembur', 'cuti', 'team_cuti'];
    if (canApprove) allowed.push('approval');
    return getSavedModuleSubTab('hr_lembur_cuti', allowed, session?.username) || 'lembur';
  });

  useEffect(() => {
    saveModuleSubTab('hr_lembur_cuti', activeTab, session?.username);
  }, [activeTab, session?.username]);
  const [loading, setLoading] = useState<boolean>(true);

  const [lemburList, setLemburList] = useState<LemburRecord[]>([]);
  const [cutiList, setCutiList] = useState<PerijinanCutiRecord[]>([]);
  const [presensiList, setPresensiList] = useState<PresensiRecord[]>([]);
  const [rosterList, setRosterList] = useState<RosterShiftRecord[]>([]);
  const [masterShifts, setMasterShifts] = useState<MasterShiftRecord[]>([]);
  const [izinPulangList, setIzinPulangList] = useState<IzinPulangAwalRecord[]>([]);

  // Form Lembur State
  const [lemburDate, setLemburDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [lemburStart, setLemburStart] = useState<string>('17:00');
  const [lemburEnd, setLemburEnd] = useState<string>('19:00');
  const [lemburDesc, setLemburDesc] = useState<string>('');
  const [isLemburIstirahat, setIsLemburIstirahat] = useState<boolean>(false);
  const [submittingLembur, setSubmittingLembur] = useState<boolean>(false);
  const [publishedPeriods, setPublishedPeriods] = useState<Record<string, PublishedPayslipPeriodMeta>>({});

  // Filter & Search states for Team Cuti
  const [teamSearchQuery, setTeamSearchQuery] = useState<string>("");
  const [teamStatusFilter, setTeamStatusFilter] = useState<"all" | "Diajukan" | "Disetujui" | "Ditolak" | "Dibatalkan">("all");
  // Confirmation Modal tanpa blocking window.confirm()
  const [confirmCutiModal, setConfirmCutiModal] = useState<{
    type: "delete" | "cancel" | "reset";
    item: PerijinanCutiRecord;
    title: string;
    desc: string;
    danger?: boolean;
  } | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState<string>("");
  const [teamDivisiFilter, setTeamDivisiFilter] = useState<string>("all");
  const [teamSortBy, setTeamSortBy] = useState<"pending_first" | "date_desc" | "date_asc" | "name_asc">("pending_first");
  const [processingCutiId, setProcessingCutiId] = useState<string | null>(null);

  // Edit Cuti Modal State
  const [editingCutiItem, setEditingCutiItem] = useState<PerijinanCutiRecord | null>(null);
  const [savingEditCuti, setSavingEditCuti] = useState<boolean>(false);

  // Form Cuti / Ijin State
  const [cutiType, setCutiType] = useState<string>('Cuti Tahunan');
  const [cutiStart, setCutiStart] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [cutiEnd, setCutiEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [jamPulangCepat, setJamPulangCepat] = useState<string>('14:00');
  const [cutiReason, setCutiReason] = useState<string>('');
  const [submittingCuti, setSubmittingCuti] = useState<boolean>(false);

  const userNik = getUserNik(session);
  const userName = session?.name || getUserPersonName(session?.username) || 'Karyawan';

  const isAdmin = isSuperadmin(session) || hasPermission(session, 'menu_hr_approval');
  
  const loadData = async () => {
    setLoading(true);
    try {
      const now = new Date();
      const startRange = new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString().slice(0, 10);
      const endRange = new Date(now.getFullYear(), now.getMonth() + 2, 0).toISOString().slice(0, 10);

      const lemburPromise = (isAdmin || canApprove) ? fetchLemburRecords() : fetchLemburRecords(userNik);
      const [lList, cList, pList, rList, mList, ipList, payslipIdx] = await Promise.all([
        lemburPromise,
        fetchCutiRecords(),
        fetchPresensiRange(startRange, endRange),
        fetchRosterShiftList(undefined, startRange, endRange),
        fetchMasterShiftList(),
        fetchIzinPulangAwalList(),
        fetchPublishedPayslipIndex().catch(() => ({ periods: {} })),
      ]);
      setLemburList(lList);
      setCutiList(cList);
      setPresensiList(pList);
      setRosterList(rList);
      setMasterShifts(mList);
      setIzinPulangList(ipList);
      setPublishedPeriods(payslipIdx?.periods || {});
    } catch (err) {
      console.warn('Gagal memuat data lembur & cuti:', err);
      onShowToast('Gagal memuat data lembur & cuti', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // O(1) Lookup Maps for Shift & Presensi
  const masterShiftMap = React.useMemo(() => {
    const map = new Map<string, MasterShiftRecord>();
    for (const ms of masterShifts) {
      if (ms.nama_shift) {
        map.set(ms.nama_shift.trim().toUpperCase(), ms);
      }
    }
    return map;
  }, [masterShifts]);

  const presensiLookupMap = React.useMemo(() => {
    const map = new Map<string, PresensiRecord>();
    for (const p of presensiList) {
      if (p.nik && p.tanggal) {
        map.set(`${p.nik.trim().toUpperCase()}_${p.tanggal.trim()}`, p);
      }
      if (p.nama && p.tanggal) {
        map.set(`NAME_${p.nama.trim().toUpperCase()}_${p.tanggal.trim()}`, p);
      }
    }
    return map;
  }, [presensiList]);

  const rosterLookupMap = React.useMemo(() => {
    const map = new Map<string, RosterShiftRecord>();
    for (const r of rosterList) {
      if (r.nik && r.tanggal) {
        map.set(`${r.nik.trim().toUpperCase()}_${r.tanggal.trim()}`, r);
      }
      if (r.nama && r.tanggal) {
        map.set(`NAME_${r.nama.trim().toUpperCase()}_${r.tanggal.trim()}`, r);
      }
    }
    return map;
  }, [rosterList]);

  const getEmployeeShiftAndAttendance = React.useCallback(
    (nik?: string, nama?: string, tanggal?: string) => {
      const cleanNik = (nik || '').trim().toUpperCase();
      const cleanNama = (nama || '').trim().toUpperCase();
      const cleanDate = (tanggal || '').trim();

      const presensi =
        (cleanNik && presensiLookupMap.get(`${cleanNik}_${cleanDate}`)) ||
        (cleanNama && presensiLookupMap.get(`NAME_${cleanNama}_${cleanDate}`)) ||
        null;

      const roster =
        (cleanNik && rosterLookupMap.get(`${cleanNik}_${cleanDate}`)) ||
        (cleanNama && rosterLookupMap.get(`NAME_${cleanNama}_${cleanDate}`)) ||
        null;

      const shiftName = roster?.shift || presensi?.shift || 'Belum Dijadwalkan';
      const ms = masterShiftMap.get(shiftName.trim().toUpperCase());

      const jamMasukShift = (roster?.jam_masuk || ms?.jam_masuk || '').slice(0, 5);
      const jamPulangShift = (roster?.jam_pulang || ms?.jam_pulang || '').slice(0, 5);
      const shiftHoursLabel =
        jamMasukShift && jamPulangShift ? `${jamMasukShift} - ${jamPulangShift}` : '';

      const jamAbsenDatang = presensi?.jam_masuk ? presensi.jam_masuk.slice(0, 5) : null;
      const jamAbsenPulang = presensi?.jam_pulang ? presensi.jam_pulang.slice(0, 5) : null;
      const statusPresensi = presensi?.status || (jamAbsenDatang ? 'Hadir' : 'Belum Absen');

      return {
        shiftName,
        shiftHoursLabel,
        jamMasukShift,
        jamPulangShift,
        jamAbsenDatang,
        jamAbsenPulang,
        statusPresensi,
        presensi,
        roster,
      };
    },
    [presensiLookupMap, rosterLookupMap, masterShiftMap]
  );

  // Calculate Lembur Duration in Hours
  const calculateDuration = (start: string, end: string): number => {
    return calculateLemburDurationHours(start, end);
  };

  // Calculate Cuti Days (returns 0 if end < start)
  const calculateCutiDays = (start: string, end: string): number => {
    if (!start || !end) return 1;
    if (end < start) return 0;
    const d1 = new Date(start);
    const d2 = new Date(end);
    const diffTime = d2.getTime() - d1.getTime();
    return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
  };

  // Handle Batal & Hapus Pengajuan Mandiri (Lembur)
  const handleDeleteMyLembur = async (id: string) => {
    const target = lemburList.find((l) => l.id === id);
    if (target) {
      const locked = findLockedPublishedPeriod(target.nik, target.tanggal, target.tanggal, publishedPeriods);
      if (locked) {
        playErrorBeep();
        onShowToast(
          `Tidak dapat membatalkan lembur — Periode gaji ${locked.label} sudah di-Publish (Tutup Buku).`,
          'error'
        );
        return;
      }
    }
    if (!confirm('Apakah Anda yakin ingin membatalkan & menghapus pengajuan lembur ini?')) return;
    try {
      await deleteLemburRecord(id);
      setLemburList((prev) => prev.filter((l) => l.id !== id));
      playSuccessBeep();
      onShowToast('Pengajuan lembur berhasil dibatalkan & dihapus.', 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal membatalkan lembur: ' + (err?.message || 'Error'), 'error');
    }
  };

  // Handle Batal & Hapus Permohonan Mandiri (Cuti)
  const handleDeleteMyCuti = async (id: string) => {
    const target = cutiList.find((c) => c.id === id);
    if (target) {
      const locked = findLockedPublishedPeriod(target.nik, target.tgl_mulai, target.tgl_selesai, publishedPeriods);
      if (locked) {
        playErrorBeep();
        onShowToast(
          `Tidak dapat membatalkan cuti — Periode gaji ${locked.label} sudah di-Publish (Tutup Buku).`,
          'error'
        );
        return;
      }
    }
    if (!confirm('Apakah Anda yakin ingin membatalkan & menghapus permohonan cuti ini?')) return;
    try {
      await deleteCutiRecord(id);
      setCutiList((prev) => prev.filter((c) => c.id !== id));
      playSuccessBeep();
      onShowToast('Permohonan cuti berhasil dibatalkan & dihapus.', 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal membatalkan cuti: ' + (err?.message || 'Error'), 'error');
    }
  };

  // Submit Lembur
  const handleSubmitLembur = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lemburDesc.trim()) {
      onShowToast('Mohon tulis deskripsi / alasan lembur!', 'warning');
      return;
    }

    const shiftInfo = getEmployeeShiftAndAttendance(userNik, userName, lemburDate);
    const validation = validateLemburSubmission({
      nik: userNik,
      tanggal: lemburDate,
      jamMulai: lemburStart,
      jamSelesai: lemburEnd,
      existingLemburList: lemburList,
      existingCutiList: cutiList,
      roster: shiftInfo.roster,
      presensi: shiftInfo.presensi,
      masterShifts,
      isBreakOvertime: isLemburIstirahat,
      deskripsi: lemburDesc,
      publishedPeriods,
      isAdminAction: isAdmin,
    });

    if (!validation.valid) {
      playErrorBeep();
      const firstErr = validation.errors[0];
      onShowToast(
        `${firstErr.title}: ${firstErr.message}${firstErr.suggestion ? ` ${firstErr.suggestion}` : ''}`,
        'error'
      );
      return;
    }

    const durasi = validation.computedDurationHours;

    setSubmittingLembur(true);
    try {
      const rateLembur = 10000; // default rate (diselaraskan dengan master bila tersedia)
      const total = Math.round(durasi * rateLembur);
      const formattedDesc = formatBreakOvertimeDescription(lemburDesc.trim(), isLemburIstirahat);

      const payload: Partial<LemburRecord> = {
        nik: userNik,
        nama: userName,
        divisi: session?.divisi || 'Warehouse',
        tanggal: lemburDate,
        deskripsi: formattedDesc,
        jam_mulai: lemburStart,
        jam_selesai: lemburEnd,
        durasi_jam: durasi,
        rate_lembur: rateLembur,
        total_lembur: total,
        status: 'Diajukan',
      };

      const res = await submitLemburRecord(payload);
      setLemburList((prev) => [res, ...prev]);
      setLemburDesc('');
      setIsLemburIstirahat(false);
      playSuccessBeep();
      onShowToast(
        isLemburIstirahat
          ? `Pengajuan Lembur Jam Istirahat (${durasi} jam) berhasil dikirim ke Approval Atasan!`
          : `Pengajuan lembur ${durasi} jam berhasil dikirim ke Admin!`,
        'success'
      );
    } catch (err) {
      playErrorBeep();
      const msg = err instanceof Error ? err.message : 'Gagal mengajukan lembur.';
      onShowToast(msg, 'error');
    } finally {
      setSubmittingLembur(false);
    }
  };

  // Submit Cuti / Ijin / Ijin Pulang Cepat
  const handleSubmitCuti = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cutiReason.trim()) {
      onShowToast('Mohon tulis keterangan / alasan pengajuan cuti/ijin!', 'warning');
      return;
    }

    const isPulangCepat = cutiType === 'Ijin Pulang Cepat';
    if (isPulangCepat && !jamPulangCepat.trim()) {
      onShowToast('Mohon isi Jam Pulang untuk Ijin Pulang Cepat!', 'warning');
      return;
    }

    const effectiveEnd = isPulangCepat ? cutiStart : cutiEnd;
    const cutiCheck = validateCutiSubmission({
      nik: userNik,
      jenis: cutiType,
      tglMulai: cutiStart,
      tglSelesai: effectiveEnd,
      existingCutiList: cutiList,
      existingLemburList: lemburList,
      publishedPeriods,
      isAdminAction: isAdmin,
    });
    if (!cutiCheck.valid) {
      playErrorBeep();
      const firstErr = cutiCheck.errors[0];
      onShowToast(
        `${firstErr.title}: ${firstErr.message}${firstErr.suggestion ? ` ${firstErr.suggestion}` : ''}`,
        'error'
      );
      return;
    }

    const days = isPulangCepat ? 1 : calculateCutiDays(cutiStart, effectiveEnd);
    const shiftInfo = getEmployeeShiftAndAttendance(userNik, userName, cutiStart);

    setSubmittingCuti(true);
    try {
      const shiftSummary = `${shiftInfo.shiftName}${shiftInfo.shiftHoursLabel ? ` (${shiftInfo.shiftHoursLabel})` : ''}`;
      const absenDatangSummary = shiftInfo.jamAbsenDatang || 'Belum Absen';
      const formattedReason = isPulangCepat
        ? `[Pulang Jam ${jamPulangCepat} • Shift: ${shiftSummary} • Absen Datang: ${absenDatangSummary}] ${cutiReason.trim()}`
        : cutiReason.trim();

      if (isPulangCepat) {
        const ipaRes = await submitIzinPulangAwalRecord({
          nik: userNik,
          nama: userName,
          divisi: session?.divisi || 'Warehouse',
          tanggal: cutiStart,
          jam_pulang_rencana: jamPulangCepat,
          jam_pulang_standar: shiftInfo.jamPulangShift || '17:00',
          shift: shiftInfo.shiftName !== 'Belum Dijadwalkan' ? shiftInfo.shiftName : 'Shift 1',
          alasan: cutiReason.trim(),
          status: 'Diajukan',
        });
        setIzinPulangList((prev) => [ipaRes, ...prev]);
      }

      const payload: Partial<PerijinanCutiRecord> = {
        nik: userNik,
        nama: userName,
        divisi: session?.divisi || 'Warehouse',
        jenis: cutiType,
        tgl_mulai: cutiStart,
        tgl_selesai: effectiveEnd,
        jumlah_hari: days,
        alasan: formattedReason,
        status: 'Diajukan',
      };

      const res = await submitCutiRecord(payload);
      setCutiList((prev) => [res, ...prev]);
      setCutiReason('');
      playSuccessBeep();
      onShowToast(
        isPulangCepat
          ? `Pengajuan Ijin Pulang Cepat (Jam ${jamPulangCepat}) berhasil dikirim ke Admin!`
          : `Pengajuan ${cutiType} (${days} hari) berhasil dikirim ke Admin!`,
        'success'
      );
    } catch (err) {
      playErrorBeep();
      const msg = err instanceof Error ? err.message : 'Gagal mengajukan cuti/ijin.';
      onShowToast(msg, 'error');
    } finally {
      setSubmittingCuti(false);
    }
  };

  // --- HANDLER APPROVAL & KELOLA CUTI TIM ---
  const handleApproveCuti = async (item: PerijinanCutiRecord) => {
    setProcessingCutiId(item.id);
    try {
      const approver = session?.name || session?.username || "Admin";
      await updateCutiStatus(item.id, "Disetujui", approver);
      if (item.jenis === 'Ijin Pulang Cepat') {
        const matchingIpa = izinPulangList.find(
          (ip) =>
            (ip.nik || '').toUpperCase() === (item.nik || '').toUpperCase() &&
            ip.tanggal === item.tgl_mulai &&
            ip.status === 'Diajukan'
        );
        if (matchingIpa) {
          await updateIzinPulangAwalStatus(matchingIpa.id, 'Disetujui', approver);
          setIzinPulangList((prev) =>
            prev.map((ip) =>
              ip.id === matchingIpa.id ? { ...ip, status: 'Disetujui', approved_by: approver } : ip
            )
          );
        }
      } else {
        await upsertRosterShiftForCuti({ ...item, status: "Disetujui", approved_by: approver });
      }
      setCutiList((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, status: "Disetujui", approved_by: approver } : c))
      );
      playSuccessBeep();
      onShowToast(
        item.jenis === 'Ijin Pulang Cepat'
          ? `Ijin Pulang Cepat ${item.nama} berhasil disetujui!`
          : `Cuti ${item.nama} (${item.jumlah_hari} hari) berhasil disetujui & masuk ke jadwal roster!`,
        "success"
      );
    } catch (err: any) {
      playErrorBeep();
      onShowToast(`Gagal menyetujui cuti: ${err?.message || "Error"}`, "error");
    } finally {
      setProcessingCutiId(null);
    }
  };

  const handleRejectCuti = async (item: PerijinanCutiRecord) => {
    const reason = prompt("Masukkan alasan penolakan cuti / ijin:") || "Ditolak oleh Atasan / HR";
    setProcessingCutiId(item.id);
    try {
      const approver = session?.name || session?.username || "Admin";
      await updateCutiStatus(item.id, "Ditolak", approver, reason);
      if (item.jenis === 'Ijin Pulang Cepat') {
        const matchingIpa = izinPulangList.find(
          (ip) =>
            (ip.nik || '').toUpperCase() === (item.nik || '').toUpperCase() &&
            ip.tanggal === item.tgl_mulai &&
            ip.status === 'Diajukan'
        );
        if (matchingIpa) {
          await updateIzinPulangAwalStatus(matchingIpa.id, 'Ditolak', approver, reason);
          setIzinPulangList((prev) =>
            prev.map((ip) =>
              ip.id === matchingIpa.id
                ? { ...ip, status: 'Ditolak', approved_by: approver, catatan: reason }
                : ip
            )
          );
        }
      } else {
        await removeRosterShiftForCuti(item);
      }
      setCutiList((prev) =>
        prev.map((c) =>
          c.id === item.id ? { ...c, status: "Ditolak", approved_by: approver, catatan: reason } : c
        )
      );
      playSuccessBeep();
      onShowToast(`Pengajuan ${item.jenis} ${item.nama} telah ditolak.`, "info");
    } catch (err: any) {
      playErrorBeep();
      onShowToast(`Gagal menolak cuti: ${err?.message || "Error"}`, "error");
    } finally {
      setProcessingCutiId(null);
    }
  };

  // Eksekusi aksi cuti terkonfirmasi via modal
  const handleExecuteConfirmedCutiAction = async () => {
    if (!confirmCutiModal) return;
    const { type, item } = confirmCutiModal;
    setProcessingCutiId(item.id);
    try {
      const approver = session?.name || session?.username || "Admin";

      if (type === "cancel") {
        await cancelCutiRecord(item, approver, cancelReasonInput);
        setCutiList((prev) =>
          prev.map((c) =>
            c.id === item.id
              ? {
                  ...c,
                  status: "Dibatalkan",
                  approved_by: approver,
                  catatan: cancelReasonInput ? `[DIBATALKAN] ${cancelReasonInput}` : `[DIBATALKAN] Dibatalkan oleh ${approver}`,
                }
              : c
          )
        );
        playSuccessBeep();
        onShowToast(`Cuti ${item.nama} berhasil dibatalkan & jadwal kerja dipulihkan!`, "info");
      } else if (type === "delete") {
        await deleteCutiRecord(item.id);
        await removeRosterShiftForCuti(item);
        setCutiList((prev) => prev.filter((c) => c.id !== item.id));
        playSuccessBeep();
        onShowToast(`Data cuti ${item.nama} berhasil dihapus permanen.`, "success");
      } else if (type === "reset") {
        await updateCutiStatus(item.id, "Diajukan", "");
        await removeRosterShiftForCuti(item);
        setCutiList((prev) =>
          prev.map((c) => (c.id === item.id ? { ...c, status: "Diajukan", approved_by: undefined } : c))
        );
        playSuccessBeep();
        onShowToast(`Status cuti ${item.nama} berhasil di-reset ke "Diajukan".`, "info");
      }
      setConfirmCutiModal(null);
    } catch (err: any) {
      playErrorBeep();
      onShowToast(`Gagal memproses cuti: ${err?.message || "Error"}`, "error");
    } finally {
      setProcessingCutiId(null);
    }
  };

  const handleResetCuti = (item: PerijinanCutiRecord) => {
    setConfirmCutiModal({
      type: "reset",
      item,
      title: "Reset Status Cuti",
      desc: `Kembalikan status cuti ${item.nama} menjadi "Diajukan" untuk ditinjau ulang?`,
      danger: false,
    });
  };

  const handleDeleteCuti = (item: PerijinanCutiRecord) => {
    setConfirmCutiModal({
      type: "delete",
      item,
      title: "Hapus Permanen Data Cuti",
      desc: `Hapus permanen data permohonan cuti ${item.nama} (${item.tgl_mulai} s/d ${item.tgl_selesai}) dari database? Data yang telah dihapus tidak dapat dipulihkan.`,
      danger: true,
    });
  };

  const handleCancelCuti = (item: PerijinanCutiRecord) => {
    setCancelReasonInput("");
    setConfirmCutiModal({
      type: "cancel",
      item,
      title: "Batalkan Cuti (Cancel Cuti)",
      desc: `Batalkan permohonan cuti ${item.nama} (${item.tgl_mulai} s/d ${item.tgl_selesai})? Jadwal kerja di roster shift akan otomatis dipulihkan ke normal sehingga karyawan dapat masuk kerja & presensi seperti biasa.`,
      danger: false,
    });
  };

  const handleSaveEditCuti = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCutiItem) return;
    setSavingEditCuti(true);
    try {
      const days = calculateCutiDays(editingCutiItem.tgl_mulai, editingCutiItem.tgl_selesai);
      await updateCutiRecord(editingCutiItem.id, {
        tgl_mulai: editingCutiItem.tgl_mulai,
        tgl_selesai: editingCutiItem.tgl_selesai,
        jumlah_hari: days,
        jenis: editingCutiItem.jenis,
        alasan: editingCutiItem.alasan,
      });
      if (editingCutiItem.status === "Disetujui") {
        await upsertRosterShiftForCuti({ ...editingCutiItem, jumlah_hari: days });
      }
      setCutiList((prev) =>
        prev.map((c) =>
          c.id === editingCutiItem.id
            ? { ...c, ...editingCutiItem, jumlah_hari: days }
            : c
        )
      );
      setEditingCutiItem(null);
      playSuccessBeep();
      onShowToast(`Perubahan cuti ${editingCutiItem.nama} berhasil disimpan!`, "success");
    } catch (err: any) {
      playErrorBeep();
      onShowToast(`Gagal mengedit data cuti: ${err?.message || "Error"}`, "error");
    } finally {
      setSavingEditCuti(false);
    }
  };

  // Distinct divisions
  const availableDivisions = Array.from(
    new Set(cutiList.map((c) => c.divisi || "Warehouse"))
  );

  // Filter & Sort Team Cuti
  const filteredAndSortedTeamCuti = cutiList
    .filter((c) => {
      if (teamSearchQuery.trim()) {
        const q = teamSearchQuery.toLowerCase();
        const matchName = (c.nama || "").toLowerCase().includes(q);
        const matchNik = (c.nik || "").toLowerCase().includes(q);
        const matchJenis = (c.jenis || "").toLowerCase().includes(q);
        const matchAlasan = (c.alasan || "").toLowerCase().includes(q);
        if (!matchName && !matchNik && !matchJenis && !matchAlasan) return false;
      }
      if (teamStatusFilter !== "all" && c.status !== teamStatusFilter) {
        return false;
      }
      if (teamDivisiFilter !== "all" && (c.divisi || "Warehouse") !== teamDivisiFilter) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (teamSortBy === "pending_first") {
        if (a.status === "Diajukan" && b.status !== "Diajukan") return -1;
        if (a.status !== "Diajukan" && b.status === "Diajukan") return 1;
        return (b.tgl_mulai || "").localeCompare(a.tgl_mulai || "");
      }
      if (teamSortBy === "date_desc") {
        return (b.tgl_mulai || "").localeCompare(a.tgl_mulai || "");
      }
      if (teamSortBy === "date_asc") {
        return (a.tgl_mulai || "").localeCompare(b.tgl_mulai || "");
      }
      if (teamSortBy === "name_asc") {
        return (a.nama || "").localeCompare(b.nama || "");
      }
      return 0;
    });

  const pendingCutiCount = cutiList.filter((c) => c.status === "Diajukan").length;
  const pendingLemburCount = lemburList.filter((l) => l.status === "Diajukan").length;
  const totalPendingCount = pendingCutiCount + pendingLemburCount;

  // Filter personal lembur
  const myLembur = lemburList.filter((l) => l.nik === userNik);
  const myCuti = cutiList.filter((c) => c.nik === userNik);

  const selectedLemburDateInfo = getEmployeeShiftAndAttendance(userNik, userName, lemburDate);
  const selectedCutiDateInfo = getEmployeeShiftAndAttendance(userNik, userName, cutiStart);

  const lemburFormValidation = React.useMemo(
    () =>
      validateLemburSubmission({
        nik: userNik,
        tanggal: lemburDate,
        jamMulai: lemburStart,
        jamSelesai: lemburEnd,
        existingLemburList: lemburList,
        existingCutiList: cutiList,
        roster: selectedLemburDateInfo.roster,
        presensi: selectedLemburDateInfo.presensi,
        masterShifts,
        isBreakOvertime: isLemburIstirahat,
        deskripsi: lemburDesc,
        publishedPeriods,
        isAdminAction: isAdmin,
      }),
    [
      userNik,
      lemburDate,
      lemburStart,
      lemburEnd,
      lemburList,
      cutiList,
      selectedLemburDateInfo.roster,
      selectedLemburDateInfo.presensi,
      masterShifts,
      isLemburIstirahat,
      lemburDesc,
      publishedPeriods,
      isAdmin,
    ]
  );

  const cutiFormValidation = React.useMemo(
    () =>
      validateCutiSubmission({
        nik: userNik,
        jenis: cutiType,
        tglMulai: cutiStart,
        tglSelesai: cutiType === 'Ijin Pulang Cepat' ? cutiStart : cutiEnd,
        existingCutiList: cutiList,
        existingLemburList: lemburList,
        publishedPeriods,
        isAdminAction: isAdmin,
      }),
    [userNik, cutiType, cutiStart, cutiEnd, cutiList, lemburList, publishedPeriods, isAdmin]
  );

  const renderShiftAndAttendanceBar = (nik?: string, nama?: string, tanggal?: string) => {
    const info = getEmployeeShiftAndAttendance(nik, nama, tanggal);
    return (
      <div className="mt-2 p-2.5 rounded-xl bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span className="text-slate-500 dark:text-slate-400">Shift:</span>
          <span className="font-extrabold text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded-md border border-indigo-500/20">
            {info.shiftName}
            {info.shiftHoursLabel ? ` (${info.shiftHoursLabel})` : ''}
          </span>
        </div>

        <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">|</span>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-500 dark:text-slate-400">Absen Datang:</span>
          {info.jamAbsenDatang ? (
            <span className="font-mono font-black text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
              {info.jamAbsenDatang}
            </span>
          ) : (
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/20">
              Belum Absen
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-500 dark:text-slate-400">Absen Pulang:</span>
          {info.jamAbsenPulang ? (
            <span className="font-mono font-black text-teal-700 dark:text-teal-300 bg-teal-500/10 px-2 py-0.5 rounded-md border border-teal-500/20">
              {info.jamAbsenPulang}
            </span>
          ) : (
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
              Belum Absen
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 animate-in fade-in duration-200">
      {/* TOP TAB NAVIGATION — Liquid Glass Sliding Pill & Mobile Expanding Tabs */}
      {(() => {
        const lcTabs: ExpandingTabItem<'approval' | 'lembur' | 'cuti' | 'team_cuti'>[] = [];
        if (canApprove) {
          lcTabs.push({
            id: 'approval',
            label: 'Approval Tim',
            shortLabel: 'Approval',
            icon: ShieldCheck,
            badge: totalPendingCount > 0 ? totalPendingCount : null,
            activePillClassName: 'bg-amber-500 shadow-amber-500/30',
            activeTextClassName: 'text-white',
          });
        }
        lcTabs.push(
          {
            id: 'lembur',
            label: 'Pengajuan Lembur',
            shortLabel: 'Lembur',
            icon: Zap,
            badge: myLembur.length,
          },
          {
            id: 'cuti',
            label: 'Ijin & Cuti Saya',
            shortLabel: 'Cuti',
            icon: Palmtree,
            badge: myCuti.length,
          },
          {
            id: 'team_cuti',
            label: 'Info Cuti Tim',
            shortLabel: 'Cuti Tim',
            icon: Users,
            badge: cutiList.length,
          }
        );

        return (
          <MobileExpandingTabs
            ariaLabel="Tab Lembur dan Cuti"
            variant="pill"
            fullWidth
            activeId={activeTab}
            onChange={(id) => setActiveTab(id)}
            items={lcTabs}
          />
        );
      })()}

      {/* ========================================================================= */}
      {/* TAB 0: APPROVAL & KELOLA TIM (KHUSUS ADMIN/ATASAN) */}
      {/* ========================================================================= */}
      {canApprove && activeTab === 'approval' && (
        <div className="animate-in fade-in duration-200">
          <HrApprovalView session={session} onShowToast={onShowToast} />
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: LEMBUR */}
      {/* ========================================================================= */}
      {activeTab === 'lembur' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* FORM INPUT LEMBUR */}
          <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-9 h-9 rounded-xl bg-primary-500/10 flex items-center justify-center text-primary-500">
                <PlusCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Form Pengajuan Lembur
                </h3>
                <p className="text-[11px] text-slate-400">Kalkulasi durasi jam otomatis</p>
              </div>
            </div>

            <form onSubmit={handleSubmitLembur} className="space-y-2.5 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Tanggal Lembur
                </label>
                <input
                  type="date"
                  value={lemburDate}
                  onChange={(e) => setLemburDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white font-mono"
                  required
                />
              </div>

              {/* INFO SHIFT & ABSENSI TANGGAL LEMBUR */}
              <div className="p-3 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>Data Shift &amp; Absensi ({lemburDate})</span>
                  </span>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                    {selectedLemburDateInfo.shiftName}
                    {selectedLemburDateInfo.shiftHoursLabel ? ` (${selectedLemburDateInfo.shiftHoursLabel})` : ''}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-0.5 text-[11px]">
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-slate-500">Jam Datang:</span>
                    <span className={`font-mono font-black ${selectedLemburDateInfo.jamAbsenDatang ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                      {selectedLemburDateInfo.jamAbsenDatang || 'Belum Absen'}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-slate-500">Jam Pulang:</span>
                    <span className={`font-mono font-black ${selectedLemburDateInfo.jamAbsenPulang ? 'text-teal-600 dark:text-teal-400' : 'text-amber-500'}`}>
                      {selectedLemburDateInfo.jamAbsenPulang || 'Belum Absen'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                    Jam Mulai
                  </label>
                  <input
                    type="time"
                    value={lemburStart}
                    onChange={(e) => setLemburStart(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                    Jam Selesai
                  </label>
                  <input
                    type="time"
                    value={lemburEnd}
                    onChange={(e) => setLemburEnd(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white font-mono"
                    required
                  />
                </div>
              </div>

              {(() => {
                const rawDur = calculateDuration(lemburStart, lemburEnd);
                const rawMinutes = Math.round(rawDur * 60);
                const roundedDur = roundLemburDurationHours(rawDur);
                return (
                  <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl space-y-1">
                    <div className="flex items-center justify-between font-bold">
                      <span className="text-slate-500">Estimasi Hitung Gaji:</span>
                      <span className="text-primary-500 font-black text-sm">
                        {roundedDur} Jam
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      Aktual {rawMinutes} menit · Aturan: ≥ 30 menit dibulatkan menjadi +1 jam, di bawah 30 menit dihitung 0.
                    </div>
                  </div>
                );
              })()}

              {/* OPSI KHUSUS: LEMBUR JAM ISTIRAHAT (MAKS 1 JAM -> MASUK APPROVAL ATASAN) */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 cursor-pointer hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors">
                <input
                  type="checkbox"
                  checked={isLemburIstirahat}
                  onChange={(e) => setIsLemburIstirahat(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                />
                <div className="space-y-0.5">
                  <div className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                    Lembur Jam Istirahat (Khusus Persetujuan Atasan)
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Maksimal 1 jam di dalam jam kerja shift (contoh: 12:00–13:00 saat jam istirahat). Tetap wajib ACC Atasan.
                  </div>
                </div>
              </label>

              {/* VALIDASI REALTIME LEMBUR (0 BYTE EGRESS) */}
              {lemburFormValidation.errors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 space-y-2">
                  {lemburFormValidation.errors.map((err, idx) => (
                    <div key={`${err.code}_${idx}`} className="flex items-start gap-2 text-[11px] text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="font-extrabold">{err.title}</div>
                        <div>{err.message}</div>
                        {err.suggestion && (
                          <div className="text-[10px] font-semibold text-rose-600/90 dark:text-rose-300/90">
                            Saran: {err.suggestion}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {lemburFormValidation.canUseBreakOvertimeMode && !isLemburIstirahat && (
                    <button
                      type="button"
                      onClick={() => setIsLemburIstirahat(true)}
                      className="w-full py-2 px-3 rounded-lg bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer"
                    >
                      Aktifkan Mode Lembur Jam Istirahat (Masuk Approval Atasan)
                    </button>
                  )}
                </div>
              )}

              {lemburFormValidation.errors.length === 0 && lemburFormValidation.warnings.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-1">
                  {lemburFormValidation.warnings.map((w, idx) => (
                    <div key={`${w.code}_${idx}`} className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">{w.title}:</span> {w.message}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Keterangan / Pekerjaan Lembur
                </label>
                <textarea
                  rows={3}
                  value={lemburDesc}
                  onChange={(e) => setLemburDesc(e.target.value)}
                  placeholder="Contoh: Photoshoot luar kota, packing pesanan event, SO..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white"
                  required
                ></textarea>
              </div>

              <button
                type="submit"
                disabled={submittingLembur || !lemburFormValidation.valid}
                className="w-full py-3 px-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-primary-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submittingLembur
                    ? 'Mengirim...'
                    : !lemburFormValidation.valid
                    ? 'Jam Lembur Ditolak — Perbaiki Dulu'
                    : 'Kirim Pengajuan Lembur'}
                </span>
              </button>
            </form>
          </div>

          {/* RIWAYAT LEMBUR SAYA */}
          <div className="lg:col-span-2 bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary-500" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  Riwayat Pengajuan Lembur Saya ({myLembur.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {myLembur.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs">
                Belum ada data pengajuan lembur pribadi.
              </div>
            ) : (
              <div className="space-y-3">
                {myLembur.map((l) => (
                  <div
                    key={l.id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {l.tanggal}
                        </span>
                        <span className="font-mono text-slate-500">
                          ({l.jam_mulai?.slice(0, 5)} - {l.jam_selesai?.slice(0, 5)})
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/10 text-amber-500">
                          {l.durasi_jam} Jam
                        </span>
                        {isBreakOvertimeDescription(l.deskripsi) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
                            Lembur Jam Istirahat
                          </span>
                        )}
                      </div>
                      {renderShiftAndAttendanceBar(l.nik, l.nama, l.tanggal)}
                      <p className="text-slate-600 dark:text-slate-400 mt-1.5">{l.deskripsi}</p>
                      {l.catatan && (
                        <div className="text-[11px] text-slate-500 mt-0.5 italic">
                          Catatan Admin: {l.catatan}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0">
                      {l.status === 'Disetujui' ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-full text-xs font-extrabold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Disetujui
                        </span>
                      ) : l.status === 'Ditolak' ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-primary-500/10 border border-primary-500/20 text-primary-600 dark:text-primary-400 rounded-full text-xs font-extrabold">
                          <XCircle className="w-3.5 h-3.5" /> Ditolak
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 rounded-full text-xs font-extrabold">
                          <AlertCircle className="w-3.5 h-3.5" /> Menunggu Approval
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: CUTI SAYA */}
      {/* ========================================================================= */}
      {activeTab === 'cuti' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* FORM INPUT CUTI / IJIN / PULANG CEPAT */}
          <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-9 h-9 rounded-xl bg-teal-500/10 flex items-center justify-center text-teal-500">
                <Palmtree className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Form Pengajuan Ijin / Cuti
                </h3>
                <p className="text-[11px] text-slate-400">Cuti tahunan, sakit, ijin, atau ijin pulang cepat</p>
              </div>
            </div>

            <form onSubmit={handleSubmitCuti} className="space-y-2.5 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Jenis Perijinan
                </label>
                <select
                  value={cutiType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setCutiType(nextType);
                    if (nextType === 'Ijin Pulang Cepat') {
                      setCutiEnd(cutiStart);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white font-extrabold"
                >
                  <option value="Cuti Tahunan">Cuti Tahunan</option>
                  <option value="Sakit">Sakit</option>
                  <option value="Ijin">Ijin Keperluan Lain</option>
                  <option value="Ijin Pulang Cepat">Ijin Pulang Cepat</option>
                </select>
              </div>

              {cutiType === 'Ijin Pulang Cepat' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                      Tanggal Ijin
                    </label>
                    <input
                      type="date"
                      value={cutiStart}
                      onChange={(e) => {
                        setCutiStart(e.target.value);
                        setCutiEnd(e.target.value);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-amber-600 dark:text-amber-400 font-bold mb-1">
                      Jam Pulang Cepat *
                    </label>
                    <input
                      type="time"
                      value={jamPulangCepat}
                      onChange={(e) => setJamPulangCepat(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-slate-900 dark:text-white font-mono font-bold"
                      required
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                      Tanggal Mulai
                    </label>
                    <input
                      type="date"
                      value={cutiStart}
                      onChange={(e) => setCutiStart(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                      Tanggal Selesai
                    </label>
                    <input
                      type="date"
                      value={cutiEnd}
                      onChange={(e) => setCutiEnd(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white font-mono"
                      required
                    />
                  </div>
                </div>
              )}

              {/* DATA SHIFT & ABSENSI KARYAWAN */}
              <div className="p-3 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>Data Shift &amp; Absensi ({cutiStart})</span>
                  </span>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                    {selectedCutiDateInfo.shiftName}
                    {selectedCutiDateInfo.shiftHoursLabel ? ` (${selectedCutiDateInfo.shiftHoursLabel})` : ''}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-0.5 text-[11px]">
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-slate-500">Absen Datang:</span>
                    <span className={`font-mono font-black ${selectedCutiDateInfo.jamAbsenDatang ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                      {selectedCutiDateInfo.jamAbsenDatang || 'Belum Absen'}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-slate-500">Absen Pulang:</span>
                    <span className={`font-mono font-black ${selectedCutiDateInfo.jamAbsenPulang ? 'text-teal-600 dark:text-teal-400' : 'text-amber-500'}`}>
                      {selectedCutiDateInfo.jamAbsenPulang || 'Belum Absen'}
                    </span>
                  </div>
                </div>
                {cutiType === 'Ijin Pulang Cepat' && (
                  <div className="pt-1 flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-300 border-t border-indigo-200/50 dark:border-indigo-800/50">
                    <span>Rencana Pulang Cepat:</span>
                    <span className="font-mono font-black">
                      Jam {jamPulangCepat || '--:--'} (Normal: {selectedCutiDateInfo.jamPulangShift || '17:00'})
                    </span>
                  </div>
                )}
              </div>

              {cutiType !== 'Ijin Pulang Cepat' && (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl flex items-center justify-between font-bold">
                  <span className="text-slate-500">Jumlah Hari:</span>
                  <span className="text-teal-600 dark:text-teal-400 font-black text-sm">
                    {calculateCutiDays(cutiStart, cutiEnd)} Hari
                  </span>
                </div>
              )}

              {cutiFormValidation.errors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 space-y-1.5">
                  {cutiFormValidation.errors.map((err, idx) => (
                    <div key={`${err.code}_${idx}`} className="flex items-start gap-2 text-[11px] text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="font-extrabold">{err.title}</div>
                        <div>{err.message}</div>
                        {err.suggestion && (
                          <div className="text-[10px] font-semibold text-rose-600/90 dark:text-rose-300/90">
                            Saran: {err.suggestion}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  {cutiType === 'Ijin Pulang Cepat'
                    ? 'Keterangan / Deskripsi Ijin Pulang Cepat *'
                    : 'Alasan / Keterangan / Deskripsi Ijin *'}
                </label>
                <textarea
                  rows={3}
                  value={cutiReason}
                  onChange={(e) => setCutiReason(e.target.value)}
                  placeholder={
                    cutiType === 'Ijin Pulang Cepat'
                      ? 'Tuliskan alasan / keperluan ijin pulang cepat secara jelas...'
                      : 'Tuliskan alasan perijinan atau cuti secara jelas...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 dark:text-white"
                  required
                ></textarea>
              </div>

              <button
                type="submit"
                disabled={submittingCuti || !cutiFormValidation.valid}
                className="w-full py-3 px-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-teal-600/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submittingCuti
                    ? 'Mengirim...'
                    : !cutiFormValidation.valid
                    ? 'Pengajuan Bentrok — Perbaiki Tanggal'
                    : cutiType === 'Ijin Pulang Cepat'
                    ? 'Kirim Ijin Pulang Cepat'
                    : 'Kirim Pengajuan Ijin / Cuti'}
                </span>
              </button>
            </form>
          </div>

          {/* RIWAYAT CUTI SAYA */}
          <div className="lg:col-span-2 bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider mb-2">
              Riwayat Cuti & Ijin Saya ({myCuti.length})
            </h3>

            {myCuti.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs">
                Belum ada riwayat perijinan atau cuti pribadi.
              </div>
            ) : (
              <div className="space-y-3">
                {myCuti.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-800 dark:text-slate-200">
                          {c.jenis}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          c.jenis === 'Ijin Pulang Cepat'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                            : 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
                        }`}>
                          {c.jumlah_hari} Hari
                        </span>
                      </div>
                      <div className="font-mono text-slate-500 mt-1">
                        {c.tgl_mulai} s/d {c.tgl_selesai}
                      </div>
                      {renderShiftAndAttendanceBar(c.nik, c.nama, c.tgl_mulai)}
                      <p className="text-slate-600 dark:text-slate-400 mt-1.5">{c.alasan}</p>
                    </div>

                    <div className="shrink-0">
                      {c.status === 'Disetujui' ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-full text-xs font-extrabold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Disetujui
                        </span>
                      ) : c.status === 'Ditolak' ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-primary-500/10 border border-primary-500/20 text-primary-600 dark:text-primary-400 rounded-full text-xs font-extrabold">
                          <XCircle className="w-3.5 h-3.5" /> Ditolak
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 rounded-full text-xs font-extrabold">
                          <AlertCircle className="w-3.5 h-3.5" /> Menunggu Approval
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: INFO CUTI TIM */}
      {activeTab === "team_cuti" && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
          {/* Header & Quick Counter Badges */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-primary-500" />
                <h3 className="text-base font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  Papan Transparansi & Kelola Cuti Tim ({cutiList.length})
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Koordinasi cuti seluruh rekan kerja warehouse & kelola approval secara langsung.
              </p>
            </div>

            {/* Quick Status Count Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setTeamStatusFilter("all")}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                  teamStatusFilter === "all"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                Semua ({cutiList.length})
              </button>
              <button
                type="button"
                onClick={() => setTeamStatusFilter("Diajukan")}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1 ${
                  teamStatusFilter === "Diajukan"
                    ? "bg-amber-500 text-white shadow-xs"
                    : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100"
                }`}
              >
                <span>Diajukan</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-600/30 font-black">
                  {cutiList.filter((c) => c.status === "Diajukan").length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTeamStatusFilter("Disetujui")}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                  teamStatusFilter === "Disetujui"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
                }`}
              >
                Disetujui ({cutiList.filter((c) => c.status === "Disetujui").length})
              </button>
              <button
                type="button"
                onClick={() => setTeamStatusFilter("Ditolak")}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                  teamStatusFilter === "Ditolak"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 hover:bg-rose-100"
                }`}
              >
                Ditolak ({cutiList.filter((c) => c.status === "Ditolak").length})
              </button>
              <button
                type="button"
                onClick={() => setTeamStatusFilter("Dibatalkan")}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                  teamStatusFilter === "Dibatalkan"
                    ? "bg-slate-700 text-white shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200"
                }`}
              >
                Dibatalkan ({cutiList.filter((c) => c.status === "Dibatalkan").length})
              </button>
            </div>
          </div>

          {/* FILTER & SEARCH TOOLBAR (Multi-Choice / DropSearch / Sort) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80">
            {/* Search Input (DropSearch Multi-Text) */}
            <div className="sm:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teamSearchQuery}
                onChange={(e) => setTeamSearchQuery(e.target.value)}
                placeholder="Cari nama karyawan, NIK, atau alasan cuti..."
                className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500 font-medium"
              />
              {teamSearchQuery && (
                <button
                  type="button"
                  onClick={() => setTeamSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filter Divisi */}
            <div className="sm:col-span-3">
              <select
                value={teamDivisiFilter}
                onChange={(e) => setTeamDivisiFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="all">Semua Divisi</option>
                {availableDivisions.map((div) => (
                  <option key={div} value={div}>
                    Divisi: {div}
                  </option>
                ))}
              </select>
            </div>

            {/* Sorting Dropdown */}
            <div className="sm:col-span-4">
              <div className="relative">
                <select
                  value={teamSortBy}
                  onChange={(e) => setTeamSortBy(e.target.value as any)}
                  className="w-full pl-3 pr-7 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="pending_first">📌 Urutkan: Diajukan (Pending) Teratas</option>
                  <option value="date_desc">📅 Tanggal Mulai: Paling Baru (Terbaru)</option>
                  <option value="date_asc">📅 Tanggal Mulai: Paling Dekat (Terdekat)</option>
                  <option value="name_asc">👤 Nama Karyawan: A - Z</option>
                </select>
              </div>
            </div>
          </div>

          {/* LIST KARTU CUTI TIM */}
          {filteredAndSortedTeamCuti.length === 0 ? (
            <div className="text-center py-12 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-dashed border-slate-200 dark:border-slate-800 text-slate-400 text-xs">
              Tidak ada data perijinan cuti yang sesuai dengan pencarian atau filter yang dipilih.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filteredAndSortedTeamCuti.map((c) => {
                const isProcessing = processingCutiId === c.id;
                return (
                  <div
                    key={c.id}
                    className="p-4 rounded-2xl bg-white dark:bg-[#101726] border border-slate-200 dark:border-slate-800/90 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition flex flex-col justify-between"
                  >
                    <div>
                      {/* Baris Atas: Nama Staf & Badge Status */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{c.nama}</span>
                            {c.status === "Diajukan" && (
                              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {c.nik} • <span className="text-slate-600 dark:text-slate-300 font-bold">{c.divisi || "Warehouse"}</span>
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            c.status === "Disetujui"
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                              : c.status === "Ditolak"
                              ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                              : c.status === "Dibatalkan"
                              ? "bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20"
                              : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>

                      {/* Periode Cuti & Durasi */}
                      <div className="mt-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">
                            Jenis Perijinan
                          </span>
                          <span className="font-extrabold text-slate-800 dark:text-slate-200">
                            {c.jenis} ({c.jumlah_hari} Hari)
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">
                            Rentang Tanggal
                          </span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                            {c.tgl_mulai} <span className="text-slate-400">s/d</span> {c.tgl_selesai}
                          </span>
                        </div>
                      </div>

                      {renderShiftAndAttendanceBar(c.nik, c.nama, c.tgl_mulai)}

                      {/* Alasan Pengajuan */}
                      {c.alasan && (
                        <div className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50/50 dark:bg-slate-900/40 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                            Alasan / Keterangan:
                          </span>
                          <p className="italic text-[11px] leading-relaxed">"{c.alasan}"</p>
                        </div>
                      )}

                      {/* Info Approval / Catatan Penolakan */}
                      {c.status === "Disetujui" && c.approved_by && (
                        <div className="mt-2 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Disetujui oleh: {c.approved_by}</span>
                        </div>
                      )}
                      {c.status === "Ditolak" && c.catatan && (
                        <div className="mt-2 text-[10px] text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Alasan Penolakan: {c.catatan}</span>
                        </div>
                      )}
                    </div>

                    {/* ACTION BUTTONS (Khusus Manager / Admin / Atasan) */}
                    {canApprove && (
                      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5 flex-wrap">
                        {/* Status Action Buttons */}
                        <div className="flex items-center gap-1.5">
                          {c.status === "Diajukan" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApproveCuti(c)}
                                disabled={isProcessing}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1 shadow-xs transition cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Setujui</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectCuti(c)}
                                disabled={isProcessing}
                                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Tolak</span>
                              </button>
                            </>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {c.status === "Disetujui" && (
                                <button
                                  type="button"
                                  onClick={() => handleCancelCuti(c)}
                                  disabled={isProcessing}
                                  className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-xl text-xs font-black flex items-center gap-1 transition cursor-pointer shadow-xs disabled:opacity-50"
                                  title="Batalkan cuti dan pulihkan jadwal kerja karyawan"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Batalkan Cuti</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleResetCuti(c)}
                                disabled={isProcessing}
                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                                title="Kembalikan status cuti ke Diajukan"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Reset ke Diajukan</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Edit & Delete Action Buttons */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingCutiItem({ ...c })}
                            disabled={isProcessing}
                            className="p-1.5 text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
                            title="Edit data permohonan cuti"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCuti(c)}
                            disabled={isProcessing}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition cursor-pointer"
                            title="Hapus permanen data cuti"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= MODAL EDIT DATA CUTI ================= */}
      {editingCutiItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#131d31] rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-primary-500/10 flex items-center justify-center text-primary-500">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Edit Permohonan Cuti
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {editingCutiItem.nama} ({editingCutiItem.nik})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingCutiItem(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditCuti} className="space-y-3 pt-3 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Jenis Perijinan
                </label>
                <select
                  value={editingCutiItem.jenis}
                  onChange={(e) =>
                    setEditingCutiItem((prev) => (prev ? { ...prev, jenis: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white font-extrabold"
                >
                  <option value="Cuti Tahunan">Cuti Tahunan</option>
                  <option value="Sakit">Sakit</option>
                  <option value="Ijin">Ijin Keperluan Lain</option>
                  <option value="Ijin Pulang Cepat">Ijin Pulang Cepat</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    required
                    value={editingCutiItem.tgl_mulai}
                    onChange={(e) =>
                      setEditingCutiItem((prev) =>
                        prev ? { ...prev, tgl_mulai: e.target.value } : null
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                    Tanggal Selesai
                  </label>
                  <input
                    type="date"
                    required
                    value={editingCutiItem.tgl_selesai}
                    onChange={(e) =>
                      setEditingCutiItem((prev) =>
                        prev ? { ...prev, tgl_selesai: e.target.value } : null
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between font-bold">
                <span className="text-slate-500">Jumlah Hari Terhitung:</span>
                <span className="text-primary-600 dark:text-primary-400 font-black text-sm">
                  {calculateCutiDays(editingCutiItem.tgl_mulai, editingCutiItem.tgl_selesai)} Hari
                </span>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Alasan Permohonan
                </label>
                <textarea
                  required
                  rows={3}
                  value={editingCutiItem.alasan}
                  onChange={(e) =>
                    setEditingCutiItem((prev) =>
                      prev ? { ...prev, alasan: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white"
                ></textarea>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCutiItem(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEditCuti}
                  className="flex-1 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-bold shadow-md shadow-primary-500/20 cursor-pointer disabled:opacity-50"
                >
                  {savingEditCuti ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ================= MODAL KONFIRMASI AKSI CUTI (CANCEL / HAPUS / RESET) ================= */}
      {confirmCutiModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                confirmCutiModal.danger ? 'bg-rose-500/10 text-rose-600' : 'bg-amber-500/10 text-amber-600'
              }`}>
                {confirmCutiModal.danger ? <AlertCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {confirmCutiModal.title}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {confirmCutiModal.item?.nama} ({confirmCutiModal.item?.tgl_mulai} s/d {confirmCutiModal.item?.tgl_selesai})
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 p-3 rounded-2xl border border-slate-100 dark:border-slate-800">
              {confirmCutiModal.desc}
            </p>

            {confirmCutiModal.type === 'cancel' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Alasan Pembatalan (Opsional):
                </label>
                <input
                  type="text"
                  value={cancelReasonInput}
                  onChange={(e) => setCancelReasonInput(e.target.value)}
                  placeholder="Contoh: Batal bepergian / diminta masuk kerja oleh atasan"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCutiModal(null)}
                disabled={Boolean(processingCutiId)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteConfirmedCutiAction}
                disabled={Boolean(processingCutiId)}
                className={`px-4 py-2 rounded-xl text-white text-xs font-black shadow-md flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                  confirmCutiModal.danger
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/20'
                    : 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/20'
                }`}
              >
                {processingCutiId ? 'Memproses...' : confirmCutiModal.danger ? 'Ya, Hapus Permanen' : confirmCutiModal.type === 'cancel' ? 'Ya, Batalkan Cuti' : 'Ya, Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};