import React, { useState, useEffect } from 'react';
import { NumberInput } from '../common/NumberInput';
import { PageInfoButton } from '../common/PageInfoButton';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Palmtree,
  Zap,
  RotateCcw,
  ShieldCheck,
  User,
  Calendar,
  Search,
  CheckCheck,
  ArrowRightLeft,
  Unlock,
  AlertTriangle,
  FileText,
  Edit2,
  Trash2,
  Undo2,
  History,
} from 'lucide-react';
import {
  UserSession,
  LemburRecord,
  PerijinanCutiRecord,
  TukarShiftRecord,
  IzinPulangAwalRecord,
  PresensiRecord,
  RosterShiftRecord,
  MasterShiftRecord,
} from '../../types';
import {
  fetchLemburRecords,
  updateLemburStatus,
  updateLemburRecord,
  deleteLemburRecord,
  fetchCutiRecords,
  updateCutiStatus,
  updateCutiRecord,
  deleteCutiRecord,
  upsertRosterShiftForCuti,
  removeRosterShiftForCuti,
  cancelCutiRecord,
  fetchTukarShiftList,
  updateTukarShiftStatus,
  deleteTukarShiftRecord,
  fetchIzinPulangAwalList,
  updateIzinPulangAwalStatus,
  deleteIzinPulangAwalRecord,
  fetchPresensiRange,
  fetchRosterShiftList,
  fetchMasterShiftList,
} from '../../services/supabase';
import { playSuccessBeep, playErrorBeep } from '../../services/audio';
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

interface HrApprovalViewProps {
  session: UserSession | null;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const HrApprovalView: React.FC<HrApprovalViewProps> = ({ session, onShowToast }) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [activeSection, setActiveSection] = useState<'lembur' | 'cuti' | 'tukar_shift' | 'izin_pulang' | 'riwayat'>(() => {
    if (typeof window !== 'undefined') {
      const pending = (window as any).__wms_pending_hr_tab;
      if (pending === 'lembur' || pending === 'cuti' || pending === 'tukar_shift' || pending === 'izin_pulang' || pending === 'riwayat') {
        return pending;
      }
    }
    return 'lembur';
  });
  const [searchHistory, setSearchHistory] = useState<string>('');
  // Modal konfirmasi tindakan cuti / lembur tanpa window.confirm (anti-block)
  const [confirmActionModal, setConfirmActionModal] = useState<{
    type: 'delete_cuti' | 'cancel_cuti' | 'reset_cuti' | 'delete_lembur';
    item: any;
    title: string;
    desc: string;
    danger?: boolean;
  } | null>(null);
  const [cancelReasonText, setCancelReasonText] = useState<string>('');
  const [filterMonth, setFilterMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));

  const [lemburList, setLemburList] = useState<LemburRecord[]>([]);
  const [cutiList, setCutiList] = useState<PerijinanCutiRecord[]>([]);
  const [tukarShiftList, setTukarShiftList] = useState<TukarShiftRecord[]>([]);
  const [izinPulangList, setIzinPulangList] = useState<IzinPulangAwalRecord[]>([]);
  const [presensiList, setPresensiList] = useState<PresensiRecord[]>([]);
  const [rosterList, setRosterList] = useState<RosterShiftRecord[]>([]);
  const [masterShifts, setMasterShifts] = useState<MasterShiftRecord[]>([]);
  const [publishedPeriods, setPublishedPeriods] = useState<Record<string, PublishedPayslipPeriodMeta>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Modal Edit State
  const [editingItem, setEditingItem] = useState<{
    type: 'lembur' | 'cuti';
    id: string;
    nik?: string;
    nama: string;
    jenis?: string;
    tanggal?: string;
    tgl_mulai?: string;
    tgl_selesai?: string;
    jam_mulai?: string;
    jam_selesai?: string;
    durasi_jam?: number;
    rate_lembur?: number;
    jumlah_hari?: number;
    alasan?: string;
    catatan?: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const now = new Date();
      const startRange = new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString().slice(0, 10);
      const endRange = new Date(now.getFullYear(), now.getMonth() + 2, 0).toISOString().slice(0, 10);

      const [lList, cList, tsList, ipList, pList, rList, mList, payslipIdx] = await Promise.all([
        fetchLemburRecords(),
        fetchCutiRecords(),
        fetchTukarShiftList(),
        fetchIzinPulangAwalList(),
        fetchPresensiRange(startRange, endRange),
        fetchRosterShiftList(undefined, startRange, endRange),
        fetchMasterShiftList(),
        fetchPublishedPayslipIndex().catch(() => ({ periods: {} })),
      ]);
      setLemburList(lList);
      setCutiList(cList);
      setTukarShiftList(tsList);
      setIzinPulangList(ipList);
      setPresensiList(pList);
      setRosterList(rList);
      setMasterShifts(mList);
      setPublishedPeriods(payslipIdx?.periods || {});
    } catch (err) {
      console.warn('Gagal memuat data persetujuan:', err);
      onShowToast('Gagal memuat data persetujuan', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    if (typeof window !== 'undefined' && (window as any).__wms_pending_hr_tab) {
      const sec = (window as any).__wms_pending_hr_tab;
      if (sec === 'lembur' || sec === 'cuti' || sec === 'tukar_shift' || sec === 'izin_pulang' || sec === 'riwayat') {
        setActiveSection(sec);
      }
      delete (window as any).__wms_pending_hr_tab;
    }

    const handleOpenHrTab = (e: Event) => {
      const sec = (e as CustomEvent)?.detail?.section;
      if (sec === 'lembur' || sec === 'cuti' || sec === 'tukar_shift' || sec === 'izin_pulang' || sec === 'riwayat') {
        setActiveSection(sec);
      }
      loadData();
    };
    window.addEventListener('wms_open_hr_approval_tab', handleOpenHrTab);
    return () => window.removeEventListener('wms_open_hr_approval_tab', handleOpenHrTab);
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

  const pendingLembur = lemburList.filter((l) => l.status === 'Diajukan');
  const pendingCuti = cutiList.filter((c) => c.status === 'Diajukan');
  const pendingTukarShift = tukarShiftList.filter((t) => t.status === 'Diajukan');
  const pendingIzinPulang = izinPulangList.filter((i) => i.status === 'Diajukan');

  // Reset / Batalkan Approval Lembur (Kembalikan ke status Diajukan)
  const handleResetLembur = async (item: LemburRecord) => {
    const locked = findLockedPublishedPeriod(item.nik, item.tanggal, item.tanggal, publishedPeriods);
    if (locked) {
      playErrorBeep();
      onShowToast(
        `Periode gaji ${locked.label} (${locked.startDate} s/d ${locked.endDate}) sudah ditutup (Slip Gaji Published). Batalkan publish periode terlebih dahulu di Rekap & Gaji sebelum mereset lembur ini.`,
        'error'
      );
      return;
    }
    if (!confirm(`Batalkan approval lembur untuk ${item.nama}? Status akan dikembalikan ke 'Diajukan'.`)) return;
    setProcessingId(item.id);
    try {
      await updateLemburStatus(item.id, 'Diajukan', '');
      setLemburList((prev) =>
        prev.map((l) => (l.id === item.id ? { ...l, status: 'Diajukan', approved_by: undefined, approved_at: undefined } : l))
      );
      playSuccessBeep();
      onShowToast(`Persetujuan lembur ${item.nama} telah dibatalkan & di-reset ke status Diajukan.`, 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal membatalkan approval lembur: ' + (err?.message || 'Error'), 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Hapus Lembur Permanen
  const handleDeleteLembur = async (item: LemburRecord) => {
    const locked = findLockedPublishedPeriod(item.nik, item.tanggal, item.tanggal, publishedPeriods);
    if (locked) {
      playErrorBeep();
      onShowToast(
        `Periode gaji ${locked.label} (${locked.startDate} s/d ${locked.endDate}) sudah ditutup (Slip Gaji Published). Batalkan publish periode terlebih dahulu di Rekap & Gaji sebelum menghapus lembur ini.`,
        'error'
      );
      return;
    }
    if (!confirm(`Hapus permanen pengajuan lembur ${item.nama} (${item.tanggal})? Tindakan ini tidak dapat dibatalkan.`)) return;
    setProcessingId(item.id);
    try {
      await deleteLemburRecord(item.id);
      setLemburList((prev) => prev.filter((l) => l.id !== item.id));
      playSuccessBeep();
      onShowToast(`Pengajuan lembur ${item.nama} berhasil dihapus permanen.`, 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menghapus lembur: ' + (err?.message || 'Error'), 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Eksekusi aksi yang dikonfirmasi di modal (Cancel, Delete, Reset)
  const handleExecuteConfirmedAction = async () => {
    if (!confirmActionModal) return;
    const { type, item } = confirmActionModal;
    const checkStart = type === 'delete_lembur' ? item.tanggal : item.tgl_mulai;
    const checkEnd = type === 'delete_lembur' ? item.tanggal : item.tgl_selesai || item.tgl_mulai;
    const locked = findLockedPublishedPeriod(item.nik, checkStart, checkEnd, publishedPeriods);
    if (locked) {
      playErrorBeep();
      onShowToast(
        `Periode gaji ${locked.label} (${locked.startDate} s/d ${locked.endDate}) sudah ditutup (Slip Gaji Published). Batalkan publish terlebih dahulu di Rekap & Gaji sebelum mengubah data ini.`,
        'error'
      );
      setConfirmActionModal(null);
      return;
    }
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || "Admin";

      if (type === "cancel_cuti") {
        await cancelCutiRecord(item, approver, cancelReasonText);
        setCutiList((prev) =>
          prev.map((c) =>
            c.id === item.id
              ? {
                  ...c,
                  status: "Dibatalkan",
                  approved_by: approver,
                  catatan: cancelReasonText ? `[DIBATALKAN] ${cancelReasonText}` : `[DIBATALKAN] Dibatalkan oleh ${approver}`,
                }
              : c
          )
        );
        playSuccessBeep();
        onShowToast(`Cuti ${item.nama} berhasil dibatalkan & jadwal kerja dipulihkan!`, 'info');
      } else if (type === "delete_cuti") {
        await deleteCutiRecord(item.id);
        await removeRosterShiftForCuti(item);
        setCutiList((prev) => prev.filter((c) => c.id !== item.id));
        playSuccessBeep();
        onShowToast(`Data cuti ${item.nama} berhasil dihapus permanen.`, 'success');
      } else if (type === "reset_cuti") {
        await updateCutiStatus(item.id, 'Diajukan', '');
        await removeRosterShiftForCuti(item);
        setCutiList((prev) =>
          prev.map((c) => (c.id === item.id ? { ...c, status: 'Diajukan', approved_by: undefined, approved_at: undefined } : c))
        );
        playSuccessBeep();
        onShowToast(`Persetujuan cuti ${item.nama} telah di-reset ke status Diajukan.`, 'info');
      } else if (type === "delete_lembur") {
        await deleteLemburRecord(item.id);
        setLemburList((prev) => prev.filter((l) => l.id !== item.id));
        playSuccessBeep();
        onShowToast(`Data lembur ${item.nama} berhasil dihapus permanen.`, 'success');
      }
      setConfirmActionModal(null);
    } catch (err: any) {
      playErrorBeep();
      onShowToast(`Gagal memproses aksi: ${err?.message || 'Error'}`, 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Reset / Batalkan Izin Pulang Awal
  const handleResetIzinPulang = async (item: IzinPulangAwalRecord) => {
    if (!confirm(`Batalkan status izin pulang ${item.nama}? Status akan dikembalikan ke 'Diajukan'.`)) return;
    setProcessingId(item.id);
    try {
      await updateIzinPulangAwalStatus(item.id, 'Diajukan', '');
      setIzinPulangList((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'Diajukan', approved_by: undefined, approved_at: undefined } : i))
      );
      playSuccessBeep();
      onShowToast(`Status izin pulang ${item.nama} berhasil di-reset ke Diajukan.`, 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal membatalkan izin: ' + (err?.message || 'Error'), 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Hapus Izin Pulang Awal Permanen
  const handleDeleteIzinPulang = async (item: IzinPulangAwalRecord) => {
    if (!confirm(`Hapus permanen izin pulang ${item.nama}?`)) return;
    setProcessingId(item.id);
    try {
      await deleteIzinPulangAwalRecord(item.id);
      setIzinPulangList((prev) => prev.filter((i) => i.id !== item.id));
      playSuccessBeep();
      onShowToast(`Izin pulang ${item.nama} berhasil dihapus permanen.`, 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menghapus izin pulang: ' + (err?.message || 'Error'), 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Hapus Tukar Shift Permanen
  const handleDeleteTukarShift = async (item: TukarShiftRecord) => {
    if (!confirm(`Hapus pengajuan tukar shift antara ${item.pemohon_nama} dan ${item.target_nama}?`)) return;
    setProcessingId(item.id);
    try {
      await deleteTukarShiftRecord(item.id);
      setTukarShiftList((prev) => prev.filter((t) => t.id !== item.id));
      playSuccessBeep();
      onShowToast('Pengajuan tukar shift berhasil dihapus.', 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menghapus tukar shift: ' + (err?.message || 'Error'), 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Simpan Perubahan Edit
  const handleSaveEdit = async () => {
    if (!editingItem) return;

    if (editingItem.type === 'lembur') {
      const targetNik = editingItem.nik || lemburList.find((l) => l.id === editingItem.id)?.nik || '';
      const targetShift = getEmployeeShiftAndAttendance(targetNik, editingItem.nama, editingItem.tanggal);
      const check = validateLemburSubmission({
        nik: targetNik,
        tanggal: editingItem.tanggal || '',
        jamMulai: editingItem.jam_mulai || '',
        jamSelesai: editingItem.jam_selesai || '',
        excludeLemburId: editingItem.id,
        existingLemburList: lemburList,
        existingCutiList: cutiList,
        roster: targetShift.roster,
        presensi: targetShift.presensi,
        masterShifts,
        deskripsi: editingItem.alasan,
        publishedPeriods,
        isAdminAction: true,
      });
      if (!check.valid) {
        playErrorBeep();
        const err = check.errors[0];
        onShowToast(`${err.title}: ${err.message}`, 'error');
        return;
      }
    } else if (editingItem.type === 'cuti') {
      const existingCuti = cutiList.find((c) => c.id === editingItem.id);
      const targetNik = editingItem.nik || existingCuti?.nik || '';
      const targetJenis = editingItem.jenis || existingCuti?.jenis || 'Cuti Tahunan';
      const check = validateCutiSubmission({
        nik: targetNik,
        jenis: targetJenis,
        tglMulai: editingItem.tgl_mulai || '',
        tglSelesai: editingItem.tgl_selesai || '',
        excludeCutiId: editingItem.id,
        existingCutiList: cutiList,
        existingLemburList: lemburList,
        publishedPeriods,
        isAdminAction: true,
      });
      if (!check.valid) {
        playErrorBeep();
        const err = check.errors[0];
        onShowToast(`${err.title}: ${err.message}`, 'error');
        return;
      }
    }

    setSavingEdit(true);
    try {
      if (editingItem.type === 'lembur') {
        const existingLembur = lemburList.find((l) => l.id === editingItem.id);
        const rate = Number(editingItem.rate_lembur ?? existingLembur?.rate_lembur ?? 10000) || 10000;
        const computedDur =
          editingItem.durasi_jam !== undefined && editingItem.durasi_jam >= 0
            ? roundLemburDurationHours(Number(editingItem.durasi_jam))
            : roundLemburDurationHours(
                calculateLemburDurationHours(editingItem.jam_mulai, editingItem.jam_selesai)
              );
        const syncedTotal = Math.round(computedDur * rate);

        await updateLemburRecord(editingItem.id, {
          tanggal: editingItem.tanggal,
          jam_mulai: editingItem.jam_mulai,
          jam_selesai: editingItem.jam_selesai,
          durasi_jam: computedDur,
          rate_lembur: rate,
          total_lembur: syncedTotal,
          deskripsi: editingItem.alasan,
          catatan: editingItem.catatan,
        });
        setLemburList((prev) =>
          prev.map((l) =>
            l.id === editingItem.id
              ? {
                  ...l,
                  tanggal: editingItem.tanggal || l.tanggal,
                  jam_mulai: editingItem.jam_mulai || l.jam_mulai,
                  jam_selesai: editingItem.jam_selesai || l.jam_selesai,
                  durasi_jam: computedDur,
                  rate_lembur: rate,
                  total_lembur: syncedTotal,
                  deskripsi: editingItem.alasan || l.deskripsi,
                  catatan: editingItem.catatan !== undefined ? editingItem.catatan : l.catatan,
                }
              : l
          )
        );
        onShowToast(
          `Data lembur berhasil diperbarui (${computedDur} jam • Rp ${syncedTotal.toLocaleString('id-ID')})!`,
          'success'
        );
      } else if (editingItem.type === 'cuti') {
        await updateCutiRecord(editingItem.id, {
          tgl_mulai: editingItem.tgl_mulai,
          tgl_selesai: editingItem.tgl_selesai,
          jumlah_hari: editingItem.jumlah_hari,
          alasan: editingItem.alasan,
          catatan: editingItem.catatan,
        });
        setCutiList((prev) =>
          prev.map((c) =>
            c.id === editingItem.id
              ? {
                  ...c,
                  tgl_mulai: editingItem.tgl_mulai || c.tgl_mulai,
                  tgl_selesai: editingItem.tgl_selesai || c.tgl_selesai,
                  jumlah_hari: editingItem.jumlah_hari !== undefined ? editingItem.jumlah_hari : c.jumlah_hari,
                  alasan: editingItem.alasan || c.alasan,
                  catatan: editingItem.catatan !== undefined ? editingItem.catatan : c.catatan,
                }
              : c
          )
        );
        onShowToast('Data cuti berhasil diperbarui!', 'success');
      }
      playSuccessBeep();
      setEditingItem(null);
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menyimpan perubahan: ' + (err?.message || 'Error'), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  // Handle Approve Lembur (cek validasi bentrok jam kerja / duplikat / cuti aktif / periode publish sebelum ACC)
  const handleApproveLembur = async (item: LemburRecord) => {
    const shiftInfo = getEmployeeShiftAndAttendance(item.nik, item.nama, item.tanggal);
    const check = validateLemburSubmission({
      nik: item.nik,
      tanggal: item.tanggal,
      jamMulai: item.jam_mulai,
      jamSelesai: item.jam_selesai,
      excludeLemburId: item.id,
      existingLemburList: lemburList,
      existingCutiList: cutiList,
      roster: shiftInfo.roster,
      presensi: shiftInfo.presensi,
      masterShifts,
      deskripsi: item.deskripsi,
      publishedPeriods,
      isAdminAction: true,
    });
    if (!check.valid) {
      playErrorBeep();
      const firstErr = check.errors[0];
      onShowToast(
        `Tidak dapat menyetujui lembur ${item.nama} — ${firstErr.title}: ${firstErr.message} Silakan Edit jam lembur atau Tolak pengajuan ini.`,
        'error'
      );
      return;
    }

    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateLemburStatus(item.id, 'Disetujui', approver);
      setLemburList((prev) =>
        prev.map((l) => (l.id === item.id ? { ...l, status: 'Disetujui', approved_by: approver } : l))
      );
      playSuccessBeep();
      onShowToast(`Lembur ${item.nama} (${item.durasi_jam} jam) berhasil disetujui!`, 'success');
    } catch (err) {
      playErrorBeep();
      onShowToast('Gagal menyetujui lembur.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Reject Lembur
  const handleRejectLembur = async (item: LemburRecord) => {
    const reason = prompt('Masukkan alasan penolakan lembur:') || 'Ditolak oleh Admin';
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateLemburStatus(item.id, 'Ditolak', approver, reason);
      setLemburList((prev) =>
        prev.map((l) => (l.id === item.id ? { ...l, status: 'Ditolak', approved_by: approver, catatan: reason } : l))
      );
      playSuccessBeep();
      onShowToast(`Lembur ${item.nama} telah ditolak.`, 'info');
    } catch (err) {
      playErrorBeep();
      onShowToast('Gagal menolak lembur.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Approve Cuti (cek kunci periode publish + validasi bentrok sebelum ACC)
  const handleApproveCuti = async (item: PerijinanCutiRecord) => {
    const check = validateCutiSubmission({
      nik: item.nik,
      jenis: item.jenis,
      tglMulai: item.tgl_mulai,
      tglSelesai: item.tgl_selesai || item.tgl_mulai,
      excludeCutiId: item.id,
      existingCutiList: cutiList,
      existingLemburList: lemburList,
      publishedPeriods,
      isAdminAction: true,
    });
    if (!check.valid) {
      playErrorBeep();
      const firstErr = check.errors[0];
      onShowToast(
        `Tidak dapat menyetujui ${item.jenis} ${item.nama} — ${firstErr.title}: ${firstErr.message}`,
        'error'
      );
      return;
    }
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateCutiStatus(item.id, 'Disetujui', approver);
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
        await upsertRosterShiftForCuti({ ...item, status: 'Disetujui', approved_by: approver });
      }
      setCutiList((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, status: 'Disetujui', approved_by: approver } : c))
      );
      playSuccessBeep();
      onShowToast(`Pengajuan ${item.jenis} ${item.nama} berhasil disetujui!`, 'success');
    } catch (err) {
      playErrorBeep();
      onShowToast('Gagal menyetujui cuti/ijin.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Reject Cuti
  const handleRejectCuti = async (item: PerijinanCutiRecord) => {
    const reason = prompt('Masukkan alasan penolakan cuti/ijin:') || 'Ditolak oleh Admin';
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateCutiStatus(item.id, 'Ditolak', approver, reason);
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
      }
      setCutiList((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, status: 'Ditolak', approved_by: approver, catatan: reason } : c))
      );
      playSuccessBeep();
      onShowToast(`Pengajuan ${item.jenis} ${item.nama} telah ditolak.`, 'info');
    } catch (err) {
      playErrorBeep();
      onShowToast('Gagal menolak cuti/ijin.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleResetCuti = async (item: PerijinanCutiRecord) => {
    const locked = findLockedPublishedPeriod(item.nik, item.tgl_mulai, item.tgl_selesai || item.tgl_mulai, publishedPeriods);
    if (locked) {
      playErrorBeep();
      onShowToast?.(
        `Periode gaji ${locked.label} (${locked.startDate} s/d ${locked.endDate}) sudah ditutup (Slip Gaji Published). Batalkan publish terlebih dahulu di Rekap & Gaji sebelum mereset cuti/izin ini.`,
        'error'
      );
      return;
    }
    if (!window.confirm(`Batal approval dan kembalikan status cuti/izin ${item.nama} menjadi "Diajukan"?`)) return;
    setProcessingId(item.id);
    try {
      await updateCutiStatus(item.id, 'Diajukan', session?.name || 'Admin', null);
      if (item.status === 'Disetujui' && item.jenis !== 'Ijin Pulang Cepat') {
        await removeRosterShiftForCuti(item);
      }
      setCutiList((prev) =>
        prev.map((r) =>
          r.id === item.id
            ? { ...r, status: 'Diajukan', approved_by: null }
            : r
        )
      );
      playSuccessBeep();
      onShowToast?.(`Status cuti/izin ${item.nama} dikembalikan ke Diajukan.`, 'success');
    } catch (err: any) {
      console.error('Failed to reset cuti:', err);
      playErrorBeep();
      onShowToast?.(err.message || 'Gagal mereset status permohonan', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleDeleteCuti = async (item: PerijinanCutiRecord) => {
    const locked = findLockedPublishedPeriod(item.nik, item.tgl_mulai, item.tgl_selesai || item.tgl_mulai, publishedPeriods);
    if (locked) {
      playErrorBeep();
      onShowToast?.(
        `Periode gaji ${locked.label} (${locked.startDate} s/d ${locked.endDate}) sudah ditutup (Slip Gaji Published). Batalkan publish terlebih dahulu di Rekap & Gaji sebelum menghapus cuti/izin ini.`,
        'error'
      );
      return;
    }
    if (!window.confirm(`Hapus permanen permohonan cuti/izin ${item.nama}? Data tidak bisa dikembalikan.`)) return;
    setProcessingId(item.id);
    try {
      await deleteCutiRecord(item.id);
      if (item.status === 'Disetujui' && item.jenis !== 'Ijin Pulang Cepat') {
        await removeRosterShiftForCuti(item);
      }
      setCutiList((prev) => prev.filter((r) => r.id !== item.id));
      playSuccessBeep();
      onShowToast?.(`Permohonan cuti/izin ${item.nama} telah dihapus.`, 'success');
    } catch (err: any) {
      console.error('Failed to delete cuti:', err);
      playErrorBeep();
      onShowToast?.(err.message || 'Gagal menghapus permohonan', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Approve Tukar Shift (AUTOMATICALLY SWAPS ROSTER SHIFTS FOR BOTH EMPLOYEES!)
  const handleApproveTukarShift = async (item: TukarShiftRecord) => {
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateTukarShiftStatus(item, 'Disetujui', approver);
      setTukarShiftList((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, status: 'Disetujui', approved_by: approver } : t))
      );
      playSuccessBeep();
      onShowToast(
        `Tukar Shift ${item.pemohon_nama} & ${item.target_nama} disetujui! Jadwal shift kedua karyawan otomatis tertukar di Roster.`,
        'success'
      );
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menyetujui tukar shift: ' + (err?.message || 'Error'), 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Reject Tukar Shift
  const handleRejectTukarShift = async (item: TukarShiftRecord) => {
    const reason = prompt('Masukkan alasan penolakan tukar shift:') || 'Ditolak oleh Admin';
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateTukarShiftStatus(item, 'Ditolak', approver, reason);
      setTukarShiftList((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, status: 'Ditolak', approved_by: approver, catatan: reason } : t))
      );
      playSuccessBeep();
      onShowToast(`Pengajuan tukar shift ditolak.`, 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menolak tukar shift.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Approve Izin Pulang Lebih Awal
  const handleApproveIzinPulang = async (item: IzinPulangAwalRecord) => {
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateIzinPulangAwalStatus(item.id, 'Disetujui', approver);
      setIzinPulangList((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'Disetujui', approved_by: approver } : i))
      );
      const matchingCuti = cutiList.find(
        (c) =>
          c.jenis === 'Ijin Pulang Cepat' &&
          (c.nik || '').toUpperCase() === (item.nik || '').toUpperCase() &&
          c.tgl_mulai === item.tanggal &&
          c.status === 'Diajukan'
      );
      if (matchingCuti) {
        await updateCutiStatus(matchingCuti.id, 'Disetujui', approver);
        setCutiList((prev) =>
          prev.map((c) =>
            c.id === matchingCuti.id ? { ...c, status: 'Disetujui', approved_by: approver } : c
          )
        );
      }
      playSuccessBeep();
      onShowToast(`Izin pulang awal ${item.nama} jam ${item.jam_pulang_rencana} berhasil disetujui!`, 'success');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menyetujui izin pulang awal.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Reject Izin Pulang Lebih Awal
  const handleRejectIzinPulang = async (item: IzinPulangAwalRecord) => {
    const reason = prompt('Masukkan alasan penolakan izin pulang awal:') || 'Ditolak oleh Admin';
    setProcessingId(item.id);
    try {
      const approver = session?.name || session?.username || 'Admin';
      await updateIzinPulangAwalStatus(item.id, 'Ditolak', approver, reason);
      setIzinPulangList((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'Ditolak', approved_by: approver, catatan: reason } : i))
      );
      const matchingCuti = cutiList.find(
        (c) =>
          c.jenis === 'Ijin Pulang Cepat' &&
          (c.nik || '').toUpperCase() === (item.nik || '').toUpperCase() &&
          c.tgl_mulai === item.tanggal &&
          c.status === 'Diajukan'
      );
      if (matchingCuti) {
        await updateCutiStatus(matchingCuti.id, 'Ditolak', approver, reason);
        setCutiList((prev) =>
          prev.map((c) =>
            c.id === matchingCuti.id
              ? { ...c, status: 'Ditolak', approved_by: approver, catatan: reason }
              : c
          )
        );
      }
      playSuccessBeep();
      onShowToast(`Izin pulang awal ${item.nama} telah ditolak.`, 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal menolak izin pulang awal.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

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
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* HEADER BANNER */}
      <div className="p-6 rounded-3xl bg-white dark:bg-[#131d31] shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-primary-500/10 border border-primary-500/20 flex items-center justify-center text-primary-500">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-black text-slate-900 dark:text-white">
                Pusat Persetujuan &amp; Validasi Operasional
              </h1>
              <PageInfoButton title="Info Pusat Persetujuan">
                <p>
                  Validasi lembur, cuti, tukar shift otomatis, dan izin pulang lebih awal karyawan warehouse.
                </p>
              </PageInfoButton>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800">
                KHUSUS ADMIN / ATASAN
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* QUICK SUMMARY CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {/* 1. LEMBUR */}
        <button
          type="button"
          onClick={() => setActiveSection('lembur')}
          className={`p-4 rounded-3xl border transition-all text-left flex items-center justify-between cursor-pointer ${
            activeSection === 'lembur'
              ? 'border-primary-500 bg-primary-500/10 ring-2 ring-primary-500/30 shadow-md'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-500">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Lembur</div>
              <div className="text-xl font-black text-slate-900 dark:text-white">
                {pendingLembur.length}
              </div>
            </div>
          </div>
          {pendingLembur.length > 0 && <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>}
        </button>

        {/* 2. CUTI */}
        <button
          type="button"
          onClick={() => setActiveSection('cuti')}
          className={`p-4 rounded-3xl border transition-all text-left flex items-center justify-between cursor-pointer ${
            activeSection === 'cuti'
              ? 'border-primary-500 bg-primary-500/10 ring-2 ring-primary-500/30 shadow-md'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/10 flex items-center justify-center text-teal-500">
              <Palmtree className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Ijin / Cuti</div>
              <div className="text-xl font-black text-slate-900 dark:text-white">
                {pendingCuti.length}
              </div>
            </div>
          </div>
          {pendingCuti.length > 0 && <span className="w-2.5 h-2.5 rounded-full bg-teal-500 animate-pulse"></span>}
        </button>

        {/* 3. TUKAR SHIFT */}
        <button
          type="button"
          onClick={() => setActiveSection('tukar_shift')}
          className={`p-4 rounded-3xl border transition-all text-left flex items-center justify-between cursor-pointer ${
            activeSection === 'tukar_shift'
              ? 'border-primary-500 bg-primary-500/10 ring-2 ring-primary-500/30 shadow-md'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 flex items-center justify-center text-indigo-500">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Tukar Shift</div>
              <div className="text-xl font-black text-slate-900 dark:text-white">
                {pendingTukarShift.length}
              </div>
            </div>
          </div>
          {pendingTukarShift.length > 0 && <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse"></span>}
        </button>

        {/* 4. IZIN PULANG AWAL */}
        <button
          type="button"
          onClick={() => setActiveSection('izin_pulang')}
          className={`p-4 rounded-3xl border transition-all text-left flex items-center justify-between cursor-pointer ${
            activeSection === 'izin_pulang'
              ? 'border-primary-500 bg-primary-500/10 ring-2 ring-primary-500/30 shadow-md'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-500">
              <Unlock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Pulang Awal</div>
              <div className="text-xl font-black text-slate-900 dark:text-white">
                {pendingIzinPulang.length}
              </div>
            </div>
          </div>
          {pendingIzinPulang.length > 0 && <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>}
        </button>

        {/* 5. RIWAYAT & REVISI */}
        <button
          type="button"
          onClick={() => setActiveSection('riwayat')}
          className={`p-3.5 rounded-3xl border transition-all text-left flex items-center justify-between cursor-pointer ${
            activeSection === 'riwayat'
              ? 'border-primary-500 bg-primary-500/10 ring-2 ring-primary-500/30 shadow-md'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-500/10 flex items-center justify-center text-indigo-500">
              <History className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Riwayat & Edit</div>
              <div className="text-base font-black text-slate-900 dark:text-white">
                {lemburList.length + cutiList.length}
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* ================= SECTION 1: APPROVAL LEMBUR ================= */}
      {activeSection === 'lembur' && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                Daftar Pengajuan Lembur Menunggu Persetujuan ({pendingLembur.length})
              </h2>
            </div>
          </div>

          {pendingLembur.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              Tidak ada pengajuan lembur yang menunggu approval saat ini.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingLembur.map((item) => {
                const shiftInfo = getEmployeeShiftAndAttendance(item.nik, item.nama, item.tanggal);
                const isBreakOt = isBreakOvertimeDescription(item.deskripsi);
                const lemburCheck = validateLemburSubmission({
                  nik: item.nik,
                  tanggal: item.tanggal,
                  jamMulai: item.jam_mulai,
                  jamSelesai: item.jam_selesai,
                  excludeLemburId: item.id,
                  existingLemburList: lemburList,
                  existingCutiList: cutiList,
                  roster: shiftInfo.roster,
                  presensi: shiftInfo.presensi,
                  masterShifts,
                  deskripsi: item.deskripsi,
                  publishedPeriods,
                  isAdminAction: true,
                });
                return (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                    !lemburCheck.valid
                      ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800'
                      : isBreakOt
                      ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                        {item.nama}
                      </span>
                      <span className="text-slate-400 font-mono">({item.nik})</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/10 text-amber-600 dark:text-amber-400">
                        {item.durasi_jam} Jam
                      </span>
                      {isBreakOt && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25">
                          Lembur Jam Istirahat (Perlu Cek Atasan)
                        </span>
                      )}
                    </div>

                    <div className="font-mono text-slate-500 mt-1">
                      Tanggal: <b>{item.tanggal}</b> • Jam Lembur: <b>{item.jam_mulai?.slice(0, 5)} s/d {item.jam_selesai?.slice(0, 5)}</b>
                    </div>
                    {renderShiftAndAttendanceBar(item.nik, item.nama, item.tanggal)}
                    {lemburCheck.errors.length > 0 && (
                      <div className="mt-2 p-2.5 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 space-y-1 text-[11px] text-rose-800 dark:text-rose-200">
                        {lemburCheck.errors.map((err, i) => (
                          <div key={`${err.code}_${i}`} className="flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                            <span>
                              <b>{err.title}:</b> {err.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {lemburCheck.errors.length === 0 && lemburCheck.warnings.length > 0 && (
                      <div className="mt-2 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                        {lemburCheck.warnings.map((w, i) => (
                          <div key={`${w.code}_${i}`} className="flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              <b>{w.title}:</b> {w.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-slate-700 dark:text-slate-300 mt-1.5">{item.deskripsi}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingItem({
                          type: 'lembur',
                          id: item.id,
                          nik: item.nik,
                          nama: item.nama,
                          tanggal: item.tanggal,
                          jam_mulai: item.jam_mulai,
                          jam_selesai: item.jam_selesai,
                          durasi_jam: item.durasi_jam,
                          rate_lembur: item.rate_lembur,
                          alasan: item.deskripsi,
                          catatan: item.catatan || '',
                        })
                      }
                      title="Edit Data Lembur"
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLembur(item)}
                      title="Hapus Pengajuan"
                      className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApproveLembur(item)}
                      disabled={processingId === item.id || !lemburCheck.valid}
                      title={!lemburCheck.valid ? 'Tidak dapat disetujui karena bentrok aturan lembur. Edit atau Tolak.' : 'Setujui Lembur'}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Setujui</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectLembur(item)}
                      disabled={processingId === item.id}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300 font-bold flex items-center gap-1.5 border border-rose-200 dark:border-rose-800 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Tolak</span>
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= SECTION 2: APPROVAL CUTI ================= */}
      {activeSection === 'cuti' && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Palmtree className="w-4 h-4 text-teal-500" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                Daftar Pengajuan Ijin &amp; Cuti ({pendingCuti.length})
              </h2>
            </div>
          </div>

          {pendingCuti.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              Tidak ada pengajuan cuti yang menunggu approval saat ini.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingCuti.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                        {item.nama}
                      </span>
                      <span className="text-slate-400 font-mono">({item.nik})</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        item.jenis === 'Ijin Pulang Cepat'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                          : 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
                      }`}>
                        {item.jenis} ({item.jumlah_hari} Hari)
                      </span>
                    </div>

                    <div className="font-mono text-slate-500 mt-1">
                      Periode: <b>{item.tgl_mulai}</b> s/d <b>{item.tgl_selesai}</b>
                    </div>
                    {renderShiftAndAttendanceBar(item.nik, item.nama, item.tgl_mulai)}
                    <p className="text-slate-700 dark:text-slate-300 mt-1.5">Alasan: "{item.alasan}"</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingItem({
                          type: 'cuti',
                          id: item.id,
                          nik: item.nik,
                          nama: item.nama,
                          jenis: item.jenis,
                          tgl_mulai: item.tgl_mulai,
                          tgl_selesai: item.tgl_selesai,
                          jumlah_hari: item.jumlah_hari,
                          alasan: item.alasan,
                          catatan: item.catatan || '',
                        })
                      }
                      title="Edit Data Cuti"
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCuti(item)}
                      title="Hapus Permohonan"
                      className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApproveCuti(item)}
                      disabled={processingId === item.id}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Setujui</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectCuti(item)}
                      disabled={processingId === item.id}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300 font-bold flex items-center gap-1.5 border border-rose-200 dark:border-rose-800 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Tolak</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= SECTION 3: APPROVAL TUKAR SHIFT ================= */}
      {activeSection === 'tukar_shift' && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-indigo-500" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                Pengajuan Tukar Shift Karyawan ({pendingTukarShift.length})
              </h2>
            </div>
            <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-3 py-1 rounded-xl">
              ⚡ Otomatis swap jadwal roster saat disetujui
            </span>
          </div>

          {pendingTukarShift.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              Tidak ada pengajuan tukar shift yang menunggu persetujuan.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingTukarShift.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-indigo-50/40 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                        {item.pemohon_nama}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-[11px] font-mono border">
                        {item.pemohon_tanggal} ({item.pemohon_shift_asal})
                      </span>
                      <ArrowRightLeft className="w-4 h-4 text-indigo-500" />
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                        {item.target_nama}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-[11px] font-mono border">
                        {item.target_tanggal} ({item.target_shift_asal})
                      </span>
                    </div>

                    <p className="text-slate-700 dark:text-slate-300">Alasan: "{item.alasan}"</p>
                    <p className="text-[11px] text-slate-400">Diajukan pada: {new Date(item.created_at || '').toLocaleString('id-ID')}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleApproveTukarShift(item)}
                      disabled={processingId === item.id}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold flex items-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Setujui &amp; Swap Jadwal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectTukarShift(item)}
                      disabled={processingId === item.id}
                      className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300 font-bold flex items-center gap-1.5 border border-rose-200 dark:border-rose-800 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Tolak</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= SECTION 4: APPROVAL IZIN PULANG AWAL ================= */}
      {activeSection === 'izin_pulang' && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Unlock className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                Pengajuan Izin Pulang Lebih Awal ({pendingIzinPulang.length})
              </h2>
            </div>
          </div>

          {pendingIzinPulang.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              Tidak ada pengajuan izin pulang awal yang menunggu persetujuan.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingIzinPulang.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-amber-50/40 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                        {item.nama}
                      </span>
                      <span className="text-slate-400 font-mono">({item.nik})</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono">
                        Pulang Jam: {item.jam_pulang_rencana} (Normal: {item.jam_pulang_standar || '17:00'})
                      </span>
                    </div>

                    <div className="font-mono text-slate-500">
                      Tanggal: <b>{item.tanggal}</b> • Shift: <b>{item.shift}</b>
                    </div>
                    {renderShiftAndAttendanceBar(item.nik, item.nama, item.tanggal)}
                    <p className="text-slate-700 dark:text-slate-300 pt-0.5">Alasan: "{item.alasan}"</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleApproveIzinPulang(item)}
                      disabled={processingId === item.id}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Setujui Izin</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectIzinPulang(item)}
                      disabled={processingId === item.id}
                      className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300 font-bold flex items-center gap-1.5 border border-rose-200 dark:border-rose-800 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Tolak</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    
      {/* ================= SECTION 5: RIWAYAT, REVISI & EDIT ================= */}
      {activeSection === 'riwayat' && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-500" />
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  Riwayat Seluruh Pengajuan, Revisi & Batal Approval
                </h2>
                <p className="text-[11px] text-slate-400">
                  Kembalikan status (reset/batal approval), edit informasi tanggal/jam, atau hapus record.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari nama / tanggal..."
                  value={searchHistory}
                  onChange={(e) => setSearchHistory(e.target.value)}
                  className="pl-9 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-48 sm:w-64"
                />
              </div>
            </div>
          </div>

          {/* TABEL LEMBUR & CUTI LENGKAP */}
          <div className="space-y-6">
            {/* RIWAYAT LEMBUR */}
            <div>
              <h3 className="text-xs font-black text-amber-500 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                <span>Semua Data Lembur ({lemburList.length})</span>
              </h3>
              {lemburList.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs">Belum ada data lembur</div>
              ) : (
                <div className="space-y-2">
                  {lemburList
                    .filter((l) =>
                      !searchHistory ||
                      l.nama.toLowerCase().includes(searchHistory.toLowerCase()) ||
                      l.tanggal.includes(searchHistory)
                    )
                    .map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-slate-900 dark:text-white">{item.nama}</span>
                            <span className="text-slate-400 font-mono">({item.nik})</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                item.status === 'Disetujui'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                  : item.status === 'Ditolak'
                                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                              }`}
                            >
                              {item.status}
                            </span>
                            <span className="font-bold text-amber-600 dark:text-amber-400">{item.durasi_jam} Jam</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            Tanggal: <b>{item.tanggal}</b> ({item.jam_mulai?.slice(0, 5)} - {item.jam_selesai?.slice(0, 5)}) — {item.deskripsi}
                          </div>
                          {renderShiftAndAttendanceBar(item.nik, item.nama, item.tanggal)}
                          {item.approved_by && (
                            <div className="text-[10px] text-slate-400 mt-1 italic">
                              Diproses oleh: <b>{item.approved_by}</b> {item.catatan && `• Catatan: "${item.catatan}"`}
                            </div>
                          )}
                        </div>

                        {/* ACTION BUTTONS (EDIT, RESET/BATALKAN, HAPUS) */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingItem({
                                type: 'lembur',
                                id: item.id,
                                nik: item.nik,
                                nama: item.nama,
                                tanggal: item.tanggal,
                                jam_mulai: item.jam_mulai,
                                jam_selesai: item.jam_selesai,
                                durasi_jam: item.durasi_jam,
                                rate_lembur: item.rate_lembur,
                                alasan: item.deskripsi,
                                catatan: item.catatan || '',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          {item.status !== 'Diajukan' && (
                            <button
                              type="button"
                              onClick={() => handleResetLembur(item)}
                              disabled={processingId === item.id}
                              title="Kembalikan ke status Diajukan"
                              className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                              <span>Batal Approval</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteLembur(item)}
                            disabled={processingId === item.id}
                            className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer transition-colors disabled:opacity-50"
                            title="Hapus Record Permanen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* RIWAYAT CUTI */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-black text-teal-500 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <Palmtree className="w-3.5 h-3.5" />
                <span>Semua Data Permohonan Cuti ({cutiList.length})</span>
              </h3>
              {cutiList.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs">Belum ada data cuti</div>
              ) : (
                <div className="space-y-2">
                  {cutiList
                    .filter((c) =>
                      !searchHistory ||
                      c.nama.toLowerCase().includes(searchHistory.toLowerCase()) ||
                      c.tgl_mulai.includes(searchHistory)
                    )
                    .map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-slate-900 dark:text-white">{item.nama}</span>
                            <span className="text-slate-400 font-mono">({item.nik})</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                item.status === 'Disetujui'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                  : item.status === 'Ditolak'
                                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                              }`}
                            >
                              {item.status}
                            </span>
                            <span className="font-bold text-teal-600 dark:text-teal-400">
                              {item.jenis} ({item.jumlah_hari} Hari)
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            Periode: <b>{item.tgl_mulai}</b> s/d <b>{item.tgl_selesai}</b> — Alasan: "{item.alasan}"
                          </div>
                          {renderShiftAndAttendanceBar(item.nik, item.nama, item.tgl_mulai)}
                          {item.approved_by && (
                            <div className="text-[10px] text-slate-400 mt-1 italic">
                              Diproses oleh: <b>{item.approved_by}</b> {item.catatan && `• Catatan: "${item.catatan}"`}
                            </div>
                          )}
                        </div>

                        {/* ACTION BUTTONS (EDIT, RESET/BATALKAN, HAPUS) */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingItem({
                                type: 'cuti',
                                id: item.id,
                                nik: item.nik,
                                nama: item.nama,
                                jenis: item.jenis,
                                tgl_mulai: item.tgl_mulai,
                                tgl_selesai: item.tgl_selesai,
                                jumlah_hari: item.jumlah_hari,
                                alasan: item.alasan,
                                catatan: item.catatan || '',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          {item.status !== 'Diajukan' && (
                            <button
                              type="button"
                              onClick={() => handleResetCuti(item)}
                              disabled={processingId === item.id}
                              title="Kembalikan ke status Diajukan"
                              className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                              <span>Batal Approval</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteCuti(item)}
                            disabled={processingId === item.id}
                            className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer transition-colors disabled:opacity-50"
                            title="Hapus Record Permanen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL EDIT DATA LEMBUR / CUTI ================= */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-primary-500/10 text-primary-500 flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Edit Pengajuan {editingItem.type === 'lembur' ? 'Lembur' : 'Cuti'}
                </h3>
              </div>
              <span className="text-xs font-bold text-slate-500">{editingItem.nama}</span>
            </div>

            <div className="space-y-3 text-xs">
              {editingItem.type === 'lembur' ? (
                <>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Tanggal Lembur</label>
                    <input
                      type="date"
                      value={editingItem.tanggal || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, tanggal: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Jam Mulai</label>
                      <input
                        type="time"
                        value={(editingItem.jam_mulai || '').slice(0, 5)}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          const nextDur = roundLemburDurationHours(
                            calculateLemburDurationHours(nextStart, editingItem.jam_selesai)
                          );
                          setEditingItem({
                            ...editingItem,
                            jam_mulai: nextStart,
                            durasi_jam: nextDur,
                          });
                        }}
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Jam Selesai</label>
                      <input
                        type="time"
                        value={(editingItem.jam_selesai || '').slice(0, 5)}
                        onChange={(e) => {
                          const nextEnd = e.target.value;
                          const nextDur = roundLemburDurationHours(
                            calculateLemburDurationHours(editingItem.jam_mulai, nextEnd)
                          );
                          setEditingItem({
                            ...editingItem,
                            jam_selesai: nextEnd,
                            durasi_jam: nextDur,
                          });
                        }}
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Durasi (Jam Bulat)</label>
                      <NumberInput
                        min={0}
                        step={1}
                        allowDecimal
                        value={editingItem.durasi_jam ?? 0}
                        selectOnFocus
                        onValueChange={(val) => setEditingItem({ ...editingItem, durasi_jam: val })}
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Total Lembur (Otomatis)</label>
                      <div className="w-full p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                        Rp {Math.round(roundLemburDurationHours(Number(editingItem.durasi_jam) || 0) * (Number(editingItem.rate_lembur) || 10000)).toLocaleString('id-ID')}
                      </div>
                    </div>
                  </div>
                  <label className="flex items-start gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isBreakOvertimeDescription(editingItem.alasan)}
                      onChange={(e) =>
                        setEditingItem({
                          ...editingItem,
                          alasan: formatBreakOvertimeDescription(editingItem.alasan || '', e.target.checked),
                        })
                      }
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer shrink-0"
                    />
                    <div className="text-[11px]">
                      <span className="font-extrabold text-slate-800 dark:text-slate-200">
                        Lembur Jam Istirahat (Maks. 1 Jam)
                      </span>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Aktifkan bila lembur dilakukan pada jam istirahat di dalam jam kerja shift.
                      </div>
                    </div>
                  </label>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Deskripsi / Pekerjaan</label>
                    <textarea
                      rows={2}
                      value={editingItem.alasan || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, alasan: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Tgl Mulai</label>
                      <input
                        type="date"
                        value={editingItem.tgl_mulai || ''}
                        onChange={(e) => setEditingItem({ ...editingItem, tgl_mulai: e.target.value })}
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Tgl Selesai</label>
                      <input
                        type="date"
                        value={editingItem.tgl_selesai || ''}
                        onChange={(e) => setEditingItem({ ...editingItem, tgl_selesai: e.target.value })}
                        className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Jumlah Hari</label>
                    <NumberInput
                      min={1}
                      value={editingItem.jumlah_hari ?? 1}
                      selectOnFocus
                      onValueChange={(val) => setEditingItem({ ...editingItem, jumlah_hari: Math.max(1, val) })}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Alasan Cuti</label>
                    <textarea
                      rows={2}
                      value={editingItem.alasan || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, alasan: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-bold mb-1">Catatan Persetujuan / Admin</label>
                <input
                  type="text"
                  value={editingItem.catatan || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, catatan: e.target.value })}
                  placeholder="Catatan opsional..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                disabled={savingEdit}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={savingEdit}
                className="flex-1 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-extrabold text-xs shadow-md shadow-primary-500/25 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
</div>
  );
};
