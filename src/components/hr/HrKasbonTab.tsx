import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  CheckCircle2,
  Trash2,
  Edit2,
  ChevronDown,
  ChevronUp,
  X,
  Banknote,
  Calendar,
  RotateCcw,
} from 'lucide-react';
import { NumberInput } from '../common/NumberInput';
import type { KaryawanRecord, UserSession } from '../../types';
import { formatLocalIsoDate, getActivePayrollPeriod } from '../../utils/hrPayrollUtils';
import {
  addMonthsToMonthKey,
  computeKasbonProgress,
  deleteKasbonRecord,
  formatMonthKeyLabel,
  generateKasbonInstallments,
  saveKasbonRecord,
  settleRemainingKasbonCash,
  updateKasbonInstallmentStatus,
  type KasbonInstallment,
  type KasbonInstallmentStatus,
  type KasbonRecord,
  type KasbonSkema,
} from '../../services/hrKasbonService';

interface HrKasbonTabProps {
  session: UserSession | null;
  karyawanList: KaryawanRecord[];
  kasbonRecords: KasbonRecord[];
  activePeriodMonthKey: string;
  loading: boolean;
  onRefresh: () => void;
  onRecordsChanged: (nextRecords: KasbonRecord[]) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const HrKasbonTab: React.FC<HrKasbonTabProps> = ({
  session,
  karyawanList,
  kasbonRecords,
  activePeriodMonthKey,
  loading,
  onRefresh,
  onRecordsChanged,
  onShowToast,
}) => {
  const activePayrollDefaultMonth = useMemo(
    () => activePeriodMonthKey || getActivePayrollPeriod().monthKey,
    [activePeriodMonthKey]
  );

  // Pilihan periode dropdown (-6 bulan s/d +18 bulan)
  const periodOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    for (let offset = -6; offset <= 18; offset++) {
      const mk = addMonthsToMonthKey(activePayrollDefaultMonth, offset);
      opts.push({ value: mk, label: formatMonthKeyLabel(mk) });
    }
    return opts;
  }, [activePayrollDefaultMonth]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'aktif' | 'lunas' | 'all'>('aktif');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modal Form Catat / Edit Kasbon
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formNik, setFormNik] = useState('');
  const [formTanggal, setFormTanggal] = useState(() => formatLocalIsoDate(new Date()));
  const [formTotal, setFormTotal] = useState<number>(0);
  const [formSkema, setFormSkema] = useState<KasbonSkema>('full');
  const [formTenor, setFormTenor] = useState<number>(2);
  const [formMulaiPeriode, setFormMulaiPeriode] = useState<string>(activePayrollDefaultMonth);
  const [formKeterangan, setFormKeterangan] = useState('');
  const [formInstallments, setFormInstallments] = useState<KasbonInstallment[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const activeKaryawanOptions = useMemo(
    () =>
      [...karyawanList]
        .filter((k) => k.status_aktif !== false)
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID')),
    [karyawanList]
  );

  const summaryStats = useMemo(() => {
    let aktifCount = 0;
    let lunasCount = 0;
    let totalSisaSaldo = 0;
    let totalPotongPeriodeIni = 0;

    kasbonRecords.forEach((rec) => {
      if (rec.status === 'dibatalkan') return;
      const prog = computeKasbonProgress(rec);
      if (prog.derivedStatus === 'aktif') {
        aktifCount += 1;
        totalSisaSaldo += prog.sisaSaldo;
      } else if (prog.derivedStatus === 'lunas') {
        lunasCount += 1;
      }
      rec.installments.forEach((inst) => {
        if (
          inst.monthKey === activePayrollDefaultMonth &&
          (inst.status === 'terjadwal' || inst.status === 'terpotong')
        ) {
          totalPotongPeriodeIni += Math.round(Number(inst.amount) || 0);
        }
      });
    });

    return { aktifCount, lunasCount, totalSisaSaldo, totalPotongPeriodeIni };
  }, [kasbonRecords, activePayrollDefaultMonth]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return kasbonRecords.filter((rec) => {
      const prog = computeKasbonProgress(rec);
      if (statusFilter === 'aktif' && prog.derivedStatus !== 'aktif') return false;
      if (statusFilter === 'lunas' && prog.derivedStatus !== 'lunas') return false;
      if (!q) return true;
      return (
        rec.nama.toLowerCase().includes(q) ||
        rec.nik.toLowerCase().includes(q) ||
        rec.id.toLowerCase().includes(q) ||
        (rec.keterangan || '').toLowerCase().includes(q) ||
        (rec.divisi || '').toLowerCase().includes(q)
      );
    });
  }, [kasbonRecords, searchQuery, statusFilter]);

  const rebuildInstallments = (total: number, startMk: string, skema: KasbonSkema, tenor: number) => {
    const count = skema === 'full' ? 1 : Math.max(2, Math.min(24, tenor || 2));
    setFormInstallments(generateKasbonInstallments(total, startMk, count));
  };

  const openCreateModal = () => {
    const firstNik = activeKaryawanOptions[0]?.nik || '';
    setEditingId(null);
    setFormNik(firstNik);
    setFormTanggal(formatLocalIsoDate(new Date()));
    setFormTotal(0);
    setFormSkema('full');
    setFormTenor(2);
    setFormMulaiPeriode(activePayrollDefaultMonth);
    setFormKeterangan('');
    setFormInstallments([]);
    setIsModalOpen(true);
  };

  const openEditModal = (rec: KasbonRecord) => {
    setEditingId(rec.id);
    setFormNik(rec.nik);
    setFormTanggal(rec.tanggal_kasbon);
    setFormTotal(rec.total_pinjaman);
    setFormSkema(rec.skema);
    setFormTenor(rec.tenor || rec.installments.length || 1);
    setFormMulaiPeriode(rec.mulai_periode || rec.installments[0]?.monthKey || activePayrollDefaultMonth);
    setFormKeterangan(rec.keterangan || '');
    setFormInstallments(rec.installments.map((i) => ({ ...i })));
    setIsModalOpen(true);
  };

  const formInstallmentSum = useMemo(
    () =>
      formInstallments
        .filter((i) => i.status !== 'dibatalkan')
        .reduce((s, i) => s + Math.round(Number(i.amount) || 0), 0),
    [formInstallments]
  );

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNik) {
      onShowToast('Pilih karyawan terlebih dahulu.', 'warning');
      return;
    }
    const targetEmp = karyawanList.find((k) => k.nik.toUpperCase() === formNik.toUpperCase());
    if (!targetEmp) {
      onShowToast('Data karyawan tidak ditemukan.', 'error');
      return;
    }
    const finalInstallments =
      formInstallments.length > 0
        ? formInstallments
        : generateKasbonInstallments(
            formTotal,
            formMulaiPeriode,
            formSkema === 'full' ? 1 : formTenor
          );
    const totalFromInst = finalInstallments
      .filter((i) => i.status !== 'dibatalkan')
      .reduce((s, i) => s + Math.round(Number(i.amount) || 0), 0);
    if (totalFromInst <= 0) {
      onShowToast('Nominal kasbon harus lebih dari Rp 0.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await saveKasbonRecord(
        {
          id: editingId || undefined,
          nik: targetEmp.nik,
          nama: targetEmp.nama,
          divisi: targetEmp.divisi,
          tanggal_kasbon: formTanggal,
          total_pinjaman: totalFromInst,
          skema: finalInstallments.length > 1 ? 'cicil' : 'full',
          tenor: finalInstallments.length,
          mulai_periode: finalInstallments[0]?.monthKey || formMulaiPeriode,
          keterangan: formKeterangan,
          installments: finalInstallments,
          created_by: session?.username || 'HR',
        },
        session?.username || 'HR'
      );
      onRecordsChanged(updated);
      setIsModalOpen(false);
      onShowToast(
        editingId
          ? `Kasbon ${targetEmp.nama} berhasil diperbarui.`
          : `Kasbon ${targetEmp.nama} (Rp ${totalFromInst.toLocaleString('id-ID')}) berhasil dicatat.`,
        'success'
      );
    } catch (err: any) {
      onShowToast('Gagal menyimpan kasbon: ' + (err?.message || 'Error'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangeInstallmentStatus = async (
    kasbonId: string,
    instId: string,
    nextStatus: KasbonInstallmentStatus
  ) => {
    setBusyId(`${kasbonId}_${instId}`);
    try {
      const updated = await updateKasbonInstallmentStatus(
        kasbonId,
        instId,
        nextStatus,
        session?.username || 'HR'
      );
      onRecordsChanged(updated);
      onShowToast('Status cicilan kasbon diperbarui.', 'success');
    } catch (err: any) {
      onShowToast('Gagal memperbarui cicilan: ' + (err?.message || 'Error'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSettleCash = async (rec: KasbonRecord) => {
    const prog = computeKasbonProgress(rec);
    if (prog.sisaSaldo <= 0) return;
    if (
      !window.confirm(
        `Tandai sisa kasbon ${rec.nama} sebesar Rp ${prog.sisaSaldo.toLocaleString('id-ID')} sebagai LUNAS TUNAI (tidak memotong gaji)?`
      )
    ) {
      return;
    }
    setBusyId(rec.id);
    try {
      const updated = await settleRemainingKasbonCash(rec.id, session?.username || 'HR');
      onRecordsChanged(updated);
      onShowToast(`Kasbon ${rec.nama} ditandai lunas tunai.`, 'success');
    } catch (err: any) {
      onShowToast('Gagal melunasi kasbon: ' + (err?.message || 'Error'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (rec: KasbonRecord) => {
    if (!window.confirm(`Hapus catatan kasbon ${rec.nama} (${rec.id})?`)) return;
    setBusyId(rec.id);
    try {
      const updated = await deleteKasbonRecord(rec.id, session?.username || 'HR');
      onRecordsChanged(updated);
      onShowToast(`Kasbon ${rec.nama} dihapus.`, 'info');
    } catch (err: any) {
      onShowToast('Gagal menghapus kasbon: ' + (err?.message || 'Error'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const renderInstallmentBadge = (status: KasbonInstallmentStatus) => {
    switch (status) {
      case 'terpotong':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            Terpotong Gaji
          </span>
        );
      case 'lunas_tunai':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
            Lunas Tunai
          </span>
        );
      case 'dibatalkan':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            Dibatalkan
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            Terjadwal
          </span>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Ringkasan Kasbon */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">Kasbon Aktif</div>
          <div className="text-xl font-black font-mono text-slate-900 dark:text-white mt-1">
            {summaryStats.aktifCount}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Pinjaman belum lunas</div>
        </div>
        <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">Total Sisa Saldo</div>
          <div className="text-xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1">
            Rp {summaryStats.totalSisaSaldo.toLocaleString('id-ID')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Belum terpotong / lunas</div>
        </div>
        <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">
            Potongan {formatMonthKeyLabel(activePayrollDefaultMonth)}
          </div>
          <div className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
            Rp {summaryStats.totalPotongPeriodeIni.toLocaleString('id-ID')}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Otomatis masuk Kalkulasi Gaji</div>
        </div>
        <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-500">Kasbon Lunas</div>
          <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            {summaryStats.lunasCount}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Selesai terbayar</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, NIK, keterangan..."
              className="pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs w-52 sm:w-64"
            />
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs font-bold">
            {(
              [
                { id: 'aktif', label: 'Aktif' },
                { id: 'lunas', label: 'Lunas' },
                { id: 'all', label: 'Semua' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Kasbon</span>
          </button>
        </div>
      </div>

      {/* Daftar Kasbon */}
      <div className="space-y-2.5">
        {filteredRecords.length === 0 ? (
          <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
            <Banknote className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Belum ada data kasbon pada filter ini
            </div>
            <p className="text-xs text-slate-400">
              Klik <b>Catat Kasbon</b> untuk menambah pinjaman dengan potongan penuh atau cicilan per periode gaji.
            </p>
          </div>
        ) : (
          filteredRecords.map((rec) => {
            const prog = computeKasbonProgress(rec);
            const isExpanded = expandedId === rec.id;
            const isRowBusy = busyId === rec.id;

            return (
              <div
                key={rec.id}
                className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
              >
                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900 dark:text-white">
                        {rec.nama}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">{rec.nik}</span>
                      {rec.divisi && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {rec.divisi}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          prog.derivedStatus === 'lunas'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {prog.derivedStatus === 'lunas' ? 'Lunas' : 'Aktif'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                        {rec.skema === 'cicil' || prog.totalCount > 1
                          ? `Cicil ${prog.paidCount}/${prog.totalCount}`
                          : 'Potong Full'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span className="font-mono">{rec.id}</span>
                      <span>Tgl: <strong className="font-mono">{rec.tanggal_kasbon}</strong></span>
                      <span>Mulai: <strong>{formatMonthKeyLabel(rec.mulai_periode)}</strong></span>
                      {rec.keterangan && <span>· {rec.keterangan}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between md:justify-end gap-3">
                    <div className="text-left md:text-right">
                      <div className="text-[10px] text-slate-400 font-bold">Total / Sisa Saldo</div>
                      <div className="text-xs font-mono">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          Rp {prog.totalTagihan.toLocaleString('id-ID')}
                        </span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span
                          className={`font-black ${
                            prog.sisaSaldo > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          Rp {prog.sisaSaldo.toLocaleString('id-ID')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {prog.sisaSaldo > 0 && (
                        <button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() => handleSettleCash(rec)}
                          className="px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer disabled:opacity-50"
                          title="Tandai sisa kasbon lunas dibayar tunai (tidak potong gaji)"
                        >
                          Lunasi Tunai
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(rec)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        title="Edit Kasbon & Jadwal"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleDelete(rec)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                        title="Hapus Kasbon"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Jadwal</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Detail Jadwal Cicilan per Periode */}
                {isExpanded && (
                  <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-4 py-3 space-y-2">
                    <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Jadwal Pemotongan Gaji ({rec.installments.length} periode)</span>
                    </div>
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131d31] overflow-hidden">
                      {rec.installments.map((inst, idx) => {
                        const instBusy = busyId === `${rec.id}_${inst.id}`;
                        const isCurrentMonth = inst.monthKey === activePayrollDefaultMonth;
                        return (
                          <div
                            key={inst.id}
                            className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                              isCurrentMonth ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-slate-400">
                                #{idx + 1}
                              </span>
                              <span className="font-bold text-slate-800 dark:text-slate-100">
                                {formatMonthKeyLabel(inst.monthKey)}
                              </span>
                              {isCurrentMonth && (
                                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                                  (Periode Aktif)
                                </span>
                              )}
                              {renderInstallmentBadge(inst.status)}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-extrabold text-slate-800 dark:text-slate-100">
                                Rp {Math.round(inst.amount).toLocaleString('id-ID')}
                              </span>
                              {inst.status === 'terjadwal' ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={instBusy}
                                    onClick={() => handleChangeInstallmentStatus(rec.id, inst.id, 'terpotong')}
                                    className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    Terpotong
                                  </button>
                                  <button
                                    type="button"
                                    disabled={instBusy}
                                    onClick={() => handleChangeInstallmentStatus(rec.id, inst.id, 'lunas_tunai')}
                                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    Bayar Tunai
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={instBusy}
                                  onClick={() => handleChangeInstallmentStatus(rec.id, inst.id, 'terjadwal')}
                                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  title="Kembalikan status menjadi Terjadwal"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Reset</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* MODAL CATAT / EDIT KASBON */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#101726] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                {editingId ? 'Edit Kasbon & Jadwal Potongan' : 'Catat Kasbon Karyawan'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                    Karyawan
                  </label>
                  <select
                    required
                    disabled={Boolean(editingId)}
                    value={formNik}
                    onChange={(e) => setFormNik(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-60"
                  >
                    {activeKaryawanOptions.map((k) => (
                      <option key={k.nik} value={k.nik}>
                        {k.nama} ({k.nik} · {k.divisi})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                    Tanggal Kasbon
                  </label>
                  <input
                    type="date"
                    required
                    value={formTanggal}
                    onChange={(e) => setFormTanggal(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                    Total Pinjaman / Kasbon (Rp)
                  </label>
                  <NumberInput
                    min={0}
                    value={formTotal}
                    selectOnFocus
                    onValueChange={(val) => {
                      setFormTotal(val);
                      rebuildInstallments(val, formMulaiPeriode, formSkema, formTenor);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                    Skema Pemotongan Gaji
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFormSkema('full');
                        rebuildInstallments(formTotal, formMulaiPeriode, 'full', 1);
                      }}
                      className={`px-2.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        formSkema === 'full'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Potong Full (1x)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextTenor = Math.max(2, formTenor);
                        setFormSkema('cicil');
                        setFormTenor(nextTenor);
                        rebuildInstallments(formTotal, formMulaiPeriode, 'cicil', nextTenor);
                      }}
                      className={`px-2.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        formSkema === 'cicil'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Cicil Bertahap
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                    {formSkema === 'full' ? 'Periode Potong Lunas' : 'Mulai Periode Potong'}
                  </label>
                  <select
                    value={formMulaiPeriode}
                    onChange={(e) => {
                      setFormMulaiPeriode(e.target.value);
                      rebuildInstallments(formTotal, e.target.value, formSkema, formTenor);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {periodOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                {formSkema === 'cicil' && (
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                      Jumlah Cicilan (Bulan)
                    </label>
                    <NumberInput
                      min={2}
                      max={24}
                      value={formTenor}
                      selectOnFocus
                      onValueChange={(val) => {
                        const nextT = Math.max(2, Math.min(24, val || 2));
                        setFormTenor(nextT);
                        rebuildInstallments(formTotal, formMulaiPeriode, 'cicil', nextT);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                  Keterangan / Keperluan
                </label>
                <input
                  type="text"
                  value={formKeterangan}
                  onChange={(e) => setFormKeterangan(e.target.value)}
                  placeholder="Mis. Keperluan keluarga / biaya berobat..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 text-xs"
                />
              </div>

              {/* Pratinjau & Edit Jadwal Potongan */}
              {formInstallments.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Jadwal Potong Gaji ({formInstallments.length} periode)
                    </span>
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                      Total: Rp {formInstallmentSum.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {formInstallments.map((inst, idx) => (
                      <div key={inst.id} className="grid grid-cols-12 gap-2 items-center text-xs">
                        <div className="col-span-1 font-mono font-bold text-slate-400">#{idx + 1}</div>
                        <div className="col-span-6">
                          <select
                            value={inst.monthKey}
                            onChange={(e) => {
                              const next = [...formInstallments];
                              next[idx] = { ...next[idx], monthKey: e.target.value };
                              setFormInstallments(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                          >
                            {periodOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-5">
                          <NumberInput
                            min={0}
                            value={inst.amount}
                            selectOnFocus
                            onValueChange={(val) => {
                              const next = [...formInstallments];
                              next[idx] = { ...next[idx], amount: val };
                              setFormInstallments(next);
                            }}
                            className="w-full px-2.5 py-1.5 text-right rounded-lg bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Kasbon'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
