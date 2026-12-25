import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  FileDown,
  FileSpreadsheet,
  Search,
  AlertTriangle,
  Check,
  Save,
  Upload,
  Trash2,
  Settings2,
  Building2,
} from 'lucide-react';
import { NumberInput } from '../common/NumberInput';
import type { UserSession, LemburRecord } from '../../types';
import type { EmployeeMonthlyPayrollRow, HrPayrollPeriod } from '../../utils/hrPayrollUtils';
import { formatLocalIsoDate } from '../../utils/hrPayrollUtils';
import { getUserPersonName } from '../../utils/userResolver';
import {
  fetchKaryawanBankMap,
  upsertKaryawanBankInfo,
  fetchBbkCompanyConfig,
  saveBbkCompanyConfig,
  exportPayrollBbkToPdf,
  exportPayrollBbkToXlsx,
  DEFAULT_BBK_COMPANY_CONFIG,
  type KaryawanBankInfo,
  type BbkLineItem,
  type BbkLemburDetailItem,
} from '../../services/hrBbkService';

interface HrBbkExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: UserSession | null;
  period: HrPayrollPeriod;
  payrollRows: EmployeeMonthlyPayrollRow[];
  lemburList?: LemburRecord[];
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

function getDefaultDueDateIso(baseDateIso: string): string {
  const m = baseDateIso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return baseDateIso;
  const y = Number(m[1]);
  const mo = Number(m[2]); // 1..12
  const d = Number(m[3]);
  // Jika tanggal >= 20, default jatuh tempo tanggal 1 bulan berikutnya (seperti contoh 28/11 -> 1/12)
  if (d >= 20) {
    const nextMonth = new Date(y, mo, 1); // mo sudah 0-indexed next month
    return formatLocalIsoDate(nextMonth);
  }
  const plus3 = new Date(y, mo - 1, d + 3);
  return formatLocalIsoDate(plus3);
}

async function compressSignatureToPngDataUrl(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });
    const maxW = 280;
    const maxH = 110;
    const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
    const w = Math.max(1, Math.round(img.width * ratio));
    const h = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia');
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export const HrBbkExportModal: React.FC<HrBbkExportModalProps> = ({
  isOpen,
  onClose,
  session,
  period,
  payrollRows,
  lemburList = [],
  onShowToast,
}) => {
  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);
  const [loadingInit, setLoadingInit] = useState(false);

  // Bank map & inline edit
  const [bankMap, setBankMap] = useState<Record<string, KaryawanBankInfo>>({});
  const [editingBankNik, setEditingBankNik] = useState<string | null>(null);
  const [bankDraft, setBankDraft] = useState<{ bank_name: string; no_rekening: string; nama_rekening: string }>({
    bank_name: 'BCA',
    no_rekening: '',
    nama_rekening: '',
  });
  const [savingBankNik, setSavingBankNik] = useState<string | null>(null);

  // Selection & overrides
  const [selectedNiks, setSelectedNiks] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [divisiFilter, setDivisiFilter] = useState('ALL');
  const [pphOverrides, setPphOverrides] = useState<Record<string, number>>({});
  const [subtotalOverrides, setSubtotalOverrides] = useState<Record<string, number>>({});

  // BBK Header & Footer Fields
  const [noBbk, setNoBbk] = useState('');
  const [tanggal, setTanggal] = useState(todayIso);
  const [jatuhTempo, setJatuhTempo] = useState(() => getDefaultDueDateIso(todayIso));
  const [namaVendor, setNamaVendor] = useState('');
  const [noInvoice, setNoInvoice] = useState('');
  const [noNpwpKtp, setNoNpwpKtp] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [bankTujuan, setBankTujuan] = useState('Terlampir');
  const [keteranganBaris1, setKeteranganBaris1] = useState('');
  const [keteranganBaris2, setKeteranganBaris2] = useState(
    'Rincian pembayaran terlampir di pengajuan pembayaran'
  );
  const [keteranganTouched, setKeteranganTouched] = useState(false);
  const [pemohonName, setPemohonName] = useState('');
  const [pemohonSignatureDataUrl, setPemohonSignatureDataUrl] = useState('');
  const [companyAddressText, setCompanyAddressText] = useState(
    DEFAULT_BBK_COMPANY_CONFIG.companyAddressLines.join('\n')
  );
  const [includeRincianAttachment, setIncludeRincianAttachment] = useState(true);
  const [showExtraHeader, setShowExtraHeader] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoadingInit(true);

    // Default pilih semua karyawan dengan gaji bersih > 0
    const initialSet = new Set<string>();
    payrollRows.forEach((r) => {
      if (r.gajiBersih > 0) initialSet.add(r.nik.toUpperCase());
    });
    setSelectedNiks(initialSet);
    setKeteranganBaris1(`Pembayaran Gaji Warehouse periode ${period.label}`);
    setKeteranganBaris2('Rincian pembayaran terlampir di pengajuan pembayaran');
    setKeteranganTouched(false);
    setPphOverrides({});
    setSubtotalOverrides({});
    setDivisiFilter('ALL');
    setSearchQuery('');

    Promise.all([fetchKaryawanBankMap(false), fetchBbkCompanyConfig(false)])
      .then(([banks, cfg]) => {
        if (!active) return;
        setBankMap(banks);
        setPemohonName(cfg.defaultPemohonName || session?.name || getUserPersonName(session?.username) || '');
        setPemohonSignatureDataUrl(cfg.pemohonSignatureDataUrl || '');
        setCompanyAddressText(
          (cfg.companyAddressLines?.length
            ? cfg.companyAddressLines
            : DEFAULT_BBK_COMPANY_CONFIG.companyAddressLines
          ).join('\n')
        );
      })
      .finally(() => {
        if (active) setLoadingInit(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, payrollRows, period.label, session]);

  // Auto-sesuaikan keterangan baris 1 saat filter divisi diubah (jika user belum edit manual)
  useEffect(() => {
    if (!isOpen || keteranganTouched) return;
    const scopeText = divisiFilter === 'ALL' ? 'Warehouse' : divisiFilter;
    setKeteranganBaris1(`Pembayaran Gaji ${scopeText} periode ${period.label}`);
  }, [divisiFilter, isOpen, keteranganTouched, period.label]);

  const divisiOptions = useMemo(() => {
    const set = new Set<string>();
    payrollRows.forEach((r) => {
      if (r.divisi) set.add(r.divisi);
    });
    return Array.from(set).sort();
  }, [payrollRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payrollRows.filter((r) => {
      if (divisiFilter !== 'ALL' && r.divisi !== divisiFilter) return false;
      if (!q) return true;
      return (
        r.nama.toLowerCase().includes(q) ||
        r.nik.toLowerCase().includes(q) ||
        (r.divisi || '').toLowerCase().includes(q) ||
        (r.jabatan || '').toLowerCase().includes(q)
      );
    });
  }, [payrollRows, divisiFilter, searchQuery]);

  const selectedItems = useMemo<BbkLineItem[]>(() => {
    return payrollRows
      .filter((r) => selectedNiks.has(r.nik.toUpperCase()))
      .map((r) => {
        const nikKey = r.nik.toUpperCase();
        const bank = bankMap[nikKey];
        const subtotal =
          subtotalOverrides[nikKey] !== undefined ? subtotalOverrides[nikKey] : Math.round(r.gajiBersih);
        const pph = pphOverrides[nikKey] ?? 0;
        return {
          nik: r.nik,
          nama: r.nama,
          divisi: r.divisi,
          jabatan: r.jabatan,
          bank_name: bank?.bank_name || 'BCA',
          no_rekening: bank?.no_rekening || '',
          nama_rekening: bank?.nama_rekening || '',
          pph,
          subtotal,
          regHadir: r.totalHariDibayar,
          tidakHadir: r.totalTidakHadirTanpaAbsen + r.totalHariCutiIzinSakit,
          sabtuHadir: 0,
          rateLembur: r.rateLembur,
          totalHariDibayar: r.totalHariDibayar,
          totalJadwalKerja: r.totalJadwalKerja,
          gajiPokok: r.gajiPokok,
          tunjangan: r.tunjangan,
          totalJamLembur: r.totalJamLembur,
          uangLembur: r.uangLembur,
          totalPendapatanKotor: r.totalPendapatanKotor,
          potonganTidakHadir: r.potonganTidakHadir,
          potonganCutiIzinSakit: r.potonganCutiIzinSakit,
          potonganTidakAbsenPulang: r.potonganTidakAbsenPulang,
          potonganTerlambat: r.potonganTerlambat,
          potonganKasbon: r.potonganKasbon,
          totalPotongan: r.totalPotongan,
        };
      });
  }, [payrollRows, selectedNiks, bankMap, subtotalOverrides, pphOverrides]);

  const missingRekeningCount = useMemo(
    () => selectedItems.filter((it) => !it.no_rekening.trim()).length,
    [selectedItems]
  );

  const grandTotal = useMemo(
    () => selectedItems.reduce((sum, it) => sum + Math.round(Number(it.subtotal) || 0), 0),
    [selectedItems]
  );

  if (!isOpen) return null;

  const toggleSelectNik = (nik: string) => {
    const key = nik.toUpperCase();
    setSelectedNiks((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectFilteredAll = () => {
    setSelectedNiks((prev) => {
      const next = new Set(prev);
      filteredRows.forEach((r) => next.add(r.nik.toUpperCase()));
      return next;
    });
  };

  const selectOnlyFiltered = () => {
    const next = new Set<string>();
    filteredRows.forEach((r) => {
      if (r.gajiBersih > 0) next.add(r.nik.toUpperCase());
    });
    setSelectedNiks(next);
  };

  const clearSelection = () => {
    setSelectedNiks(new Set());
  };

  const startEditBank = (nik: string) => {
    const key = nik.toUpperCase();
    const existing = bankMap[key];
    setEditingBankNik(key);
    setBankDraft({
      bank_name: existing?.bank_name || 'BCA',
      no_rekening: existing?.no_rekening || '',
      nama_rekening: existing?.nama_rekening || '',
    });
  };

  const handleSaveInlineBank = async (nik: string) => {
    const key = nik.toUpperCase();
    setSavingBankNik(key);
    try {
      const updated = await upsertKaryawanBankInfo(key, bankDraft, session?.username || 'HR');
      setBankMap(updated);
      setEditingBankNik(null);
      onShowToast(`Rekening ${key} tersimpan.`, 'success');
    } catch (err: any) {
      onShowToast('Gagal simpan rekening: ' + (err?.message || 'Error'), 'error');
    } finally {
      setSavingBankNik(null);
    }
  };

  const handleUploadSignature = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressSignatureToPngDataUrl(file);
      setPemohonSignatureDataUrl(dataUrl);
      onShowToast('Gambar tanda tangan pemohon siap dipakai di PDF BBK.', 'success');
    } catch {
      onShowToast('Gagal membaca file tanda tangan.', 'error');
    }
  };

  const buildPayloadAndPersistConfig = () => {
    const addressLines = companyAddressText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    // Simpan konfigurasi default BBK di background agar bulan depan langsung siap pakai
    saveBbkCompanyConfig(
      {
        companyAddressLines:
          addressLines.length > 0 ? addressLines : DEFAULT_BBK_COMPANY_CONFIG.companyAddressLines,
        defaultPemohonName: pemohonName.trim(),
        defaultBankLabel: 'BCA',
        pemohonSignatureDataUrl,
      },
      session?.username || 'HR'
    ).catch(() => {});

    const shortLabel =
      divisiFilter !== 'ALL'
        ? `gaji ${divisiFilter} ${period.label}`
        : `gaji ${period.label}`;

    const selectedNikSet = new Set(selectedItems.map((it) => it.nik.toUpperCase()));
    const nameByNik = new Map(selectedItems.map((it) => [it.nik.toUpperCase(), it.nama]));
    const lemburItems: BbkLemburDetailItem[] = lemburList
      .filter((l) => {
        const nikUpper = String(l.nik || '').trim().toUpperCase();
        if (!selectedNikSet.has(nikUpper)) return false;
        if (l.status !== 'Disetujui') return false;
        const durMenit = Math.round((Number(l.durasi_jam) || 0) * 60);
        if (durMenit < 20) return false;
        if (period.startDate && l.tanggal < period.startDate) return false;
        if (period.endDate && l.tanggal > period.endDate) return false;
        return true;
      })
      .map((l) => {
        const nikUpper = String(l.nik || '').trim().toUpperCase();
        return {
          nik: nikUpper,
          nama: nameByNik.get(nikUpper) || l.nama || nikUpper,
          tanggal: l.tanggal,
          jam_mulai: l.jam_mulai || '',
          jam_selesai: l.jam_selesai || '',
          keterangan: (l.deskripsi || l.catatan || '-').replace(/^\[LEMBUR ISTIRAHAT\]\s*/i, ''),
          durasi_jam: Number(l.durasi_jam) || 0,
        };
      });

    const perihalAuto =
      divisiFilter !== 'ALL'
        ? `Pembayaran Gaji ${divisiFilter}`
        : keteranganBaris1.trim().replace(/\s+periode\s+.+$/i, '') || 'Pembayaran Gaji Warehouse';

    return {
      titleFilePrefix: shortLabel,
      periodLabel: period.label,
      periodRangeLabel: period.rangeLabel,
      periodStartDate: period.startDate,
      periodEndDate: period.endDate,
      perihal: perihalAuto,
      divisiSignatureLabel: 'Warehouse',
      includeRincianAttachment,
      lemburItems,
      noBbk: noBbk.trim(),
      tanggal,
      jatuhTempo,
      namaVendor: namaVendor.trim(),
      noInvoice: noInvoice.trim(),
      noNpwpKtp: noNpwpKtp.trim(),
      contactPerson: contactPerson.trim(),
      bankTujuan: selectedItems.length === 1 ? selectedItems[0].bank_name || 'BCA' : bankTujuan.trim() || 'Terlampir',
      keteranganBaris1: keteranganBaris1.trim(),
      keteranganBaris2: keteranganBaris2.trim(),
      pemohonName: pemohonName.trim(),
      pemohonSignatureDataUrl,
      companyAddressLines:
        addressLines.length > 0 ? addressLines : DEFAULT_BBK_COMPANY_CONFIG.companyAddressLines,
      items: selectedItems,
    };
  };

  const handleExportPdf = () => {
    if (selectedItems.length === 0) {
      onShowToast('Pilih minimal 1 karyawan untuk dimasukkan ke BBK.', 'warning');
      return;
    }
    const payload = buildPayloadAndPersistConfig();
    exportPayrollBbkToPdf(payload);
    onShowToast(`PDF BBK (${selectedItems.length} karyawan) berhasil diunduh.`, 'success');
  };

  const handleExportXlsx = () => {
    if (selectedItems.length === 0) {
      onShowToast('Pilih minimal 1 karyawan untuk dimasukkan ke BBK.', 'warning');
      return;
    }
    const payload = buildPayloadAndPersistConfig();
    exportPayrollBbkToXlsx(payload);
    onShowToast(`Excel BBK (${selectedItems.length} karyawan) berhasil diunduh.`, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-[#101726] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Pengajuan Pembayaran Gaji (BBK)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Periode {period.label} ({period.rangeLabel}) · Format Bukti Bank Keluar Finance
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Form Isian Utama BBK */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                Tanggal Pengajuan
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                Jatuh Tempo
              </label>
              <input
                type="date"
                value={jatuhTempo}
                onChange={(e) => setJatuhTempo(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                Nama Pemohon
              </label>
              <input
                type="text"
                value={pemohonName}
                onChange={(e) => setPemohonName(e.target.value)}
                placeholder="Nama pemohon"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                No. BBK (Opsional)
              </label>
              <input
                type="text"
                value={noBbk}
                onChange={(e) => setNoBbk(e.target.value)}
                placeholder="Kosongkan untuk diisi Finance"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Keterangan Tambahan (2 Baris) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                Keterangan Tambahan (Baris 1)
              </label>
              <input
                type="text"
                value={keteranganBaris1}
                onChange={(e) => {
                  setKeteranganTouched(true);
                  setKeteranganBaris1(e.target.value);
                }}
                placeholder="Pembayaran Gaji QC dan OB Warehouse periode ..."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                Keterangan Tambahan (Baris 2)
              </label>
              <input
                type="text"
                value={keteranganBaris2}
                onChange={(e) => setKeteranganBaris2(e.target.value)}
                placeholder="Rincian pembayaran terlampir di pengajuan pembayaran"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Pengaturan Tambahan (Collapsible): Alamat Kantor, TTD Pemohon, Vendor/Invoice */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setShowExtraHeader((v) => !v)}
              className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900/50 rounded-xl cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Settings2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Pengaturan Kop Alamat, Tanda Tangan Pemohon &amp; Kolom Opsional</span>
              </span>
              <span className="text-[11px] text-indigo-600 dark:text-indigo-400">
                {showExtraHeader ? 'Sembunyikan' : 'Atur'}
              </span>
            </button>

            {showExtraHeader && (
              <div className="p-3.5 pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1 flex items-center gap-1">
                    <Building2 className="w-3 h-3" />
                    <span>Alamat Kop Kiri (3 Baris)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={companyAddressText}
                    onChange={(e) => setCompanyAddressText(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-[11px] text-slate-800 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      Bank Tujuan (Header)
                    </label>
                    <input
                      type="text"
                      value={bankTujuan}
                      onChange={(e) => setBankTujuan(e.target.value)}
                      placeholder="Terlampir"
                      className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-[11px]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">Nama Vendor</label>
                      <input
                        type="text"
                        value={namaVendor}
                        onChange={(e) => setNamaVendor(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">No. Invoice</label>
                      <input
                        type="text"
                        value={noInvoice}
                        onChange={(e) => setNoInvoice(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-[11px]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">No. NPWP/KTP</label>
                      <input
                        type="text"
                        value={noNpwpKtp}
                        onChange={(e) => setNoNpwpKtp(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">Contact Person</label>
                      <input
                        type="text"
                        value={contactPerson}
                        onChange={(e) => setContactPerson(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-[11px]"
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    Gambar Tanda Tangan Pemohon (Opsional)
                  </label>
                  <div className="p-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex flex-col items-center justify-center gap-2 min-h-[86px]">
                    {pemohonSignatureDataUrl ? (
                      <>
                        <img
                          src={pemohonSignatureDataUrl}
                          alt="TTD Pemohon"
                          className="max-h-12 object-contain bg-white rounded px-2 py-0.5"
                        />
                        <button
                          type="button"
                          onClick={() => setPemohonSignatureDataUrl('')}
                          className="text-[11px] font-bold text-rose-600 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus TTD</span>
                        </button>
                      </>
                    ) : (
                      <label className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload PNG / JPG TTD</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleUploadSignature}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Filter & Daftar Karyawan */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama / NIK..."
                    className="pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs w-44 sm:w-52"
                  />
                </div>
                <select
                  value={divisiFilter}
                  onChange={(e) => setDivisiFilter(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                >
                  <option value="ALL">Semua Divisi</option>
                  {divisiOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={selectOnlyFiltered}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Hanya Filter Ini
                </button>
                <button
                  type="button"
                  onClick={selectFilteredAll}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  + Tambah Semua
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            {missingRekeningCount > 0 && (
              <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  <b>{missingRekeningCount} karyawan</b> yang dipilih belum memiliki nomor rekening. Klik <b>Isi Rekening</b> langsung di tabel untuk melengkapi.
                </span>
              </div>
            )}

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500">
                    <th className="py-2 px-2.5 w-9 text-center">Pilih</th>
                    <th className="py-2 px-2.5">Nama Karyawan</th>
                    <th className="py-2 px-2.5 min-w-[210px]">Bank &amp; No. Rekening</th>
                    <th className="py-2 px-2.5 w-28 text-right">PPH (Rp)</th>
                    <th className="py-2 px-2.5 w-36 text-right">Subtotal (Rp)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {loadingInit ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Memuat data rekening karyawan...
                      </td>
                    </tr>
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Tidak ada karyawan sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((r) => {
                      const nikKey = r.nik.toUpperCase();
                      const checked = selectedNiks.has(nikKey);
                      const bank = bankMap[nikKey];
                      const isEditingBank = editingBankNik === nikKey;
                      const currentSubtotal =
                        subtotalOverrides[nikKey] !== undefined
                          ? subtotalOverrides[nikKey]
                          : Math.round(r.gajiBersih);
                      const currentPph = pphOverrides[nikKey] ?? 0;

                      return (
                        <tr
                          key={r.nik}
                          className={
                            checked
                              ? 'bg-indigo-50/35 dark:bg-indigo-950/15'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-900/40'
                          }
                        >
                          <td className="py-2 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectNik(r.nik)}
                              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="font-bold text-slate-800 dark:text-slate-100">{r.nama}</div>
                            <div className="text-[10px] text-slate-500">
                              <span className="font-mono">{r.nik}</span> · {r.divisi}
                              {r.jabatan ? ` · ${r.jabatan}` : ''}
                            </div>
                          </td>
                          <td className="py-2 px-2.5">
                            {isEditingBank ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <input
                                  type="text"
                                  value={bankDraft.bank_name}
                                  onChange={(e) =>
                                    setBankDraft({ ...bankDraft, bank_name: e.target.value.toUpperCase() })
                                  }
                                  placeholder="BCA"
                                  className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131d31] text-[11px] font-bold"
                                />
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={bankDraft.no_rekening}
                                  onChange={(e) =>
                                    setBankDraft({
                                      ...bankDraft,
                                      no_rekening: e.target.value.replace(/[^0-9\-\s]/g, ''),
                                    })
                                  }
                                  placeholder="No. Rekening"
                                  className="w-32 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131d31] text-[11px] font-mono"
                                />
                                <button
                                  type="button"
                                  disabled={savingBankNik === nikKey}
                                  onClick={() => handleSaveInlineBank(r.nik)}
                                  className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                                  title="Simpan Rekening"
                                >
                                  {savingBankNik === nikKey ? (
                                    <Check className="w-3.5 h-3.5 animate-pulse" />
                                  ) : (
                                    <Save className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBankNik(null)}
                                  className="p-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 cursor-pointer"
                                  title="Batal"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : bank?.no_rekening ? (
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <span className="font-bold text-slate-700 dark:text-slate-200 mr-1.5">
                                    {bank.bank_name || 'BCA'}
                                  </span>
                                  <span className="font-mono text-slate-800 dark:text-slate-100">
                                    {bank.no_rekening}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => startEditBank(r.nik)}
                                  className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                >
                                  Ubah
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => startEditBank(r.nik)}
                                className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold hover:bg-amber-200 cursor-pointer"
                              >
                                + Isi Rekening
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <NumberInput
                              min={0}
                              value={currentPph}
                              selectOnFocus
                              onValueChange={(val) =>
                                setPphOverrides((prev) => ({ ...prev, [nikKey]: val }))
                              }
                              className="w-24 px-2 py-1 text-right bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-mono"
                            />
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <NumberInput
                              min={0}
                              value={currentSubtotal}
                              selectOnFocus
                              onValueChange={(val) =>
                                setSubtotalOverrides((prev) => ({ ...prev, [nikKey]: val }))
                              }
                              className="w-32 px-2 py-1 text-right bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-mono font-bold"
                            />
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5 whitespace-nowrap">
                              Pokok {Math.round(r.gajiPokok).toLocaleString('id-ID')}
                              {r.uangLembur > 0 ? ` +Lbr ${Math.round(r.uangLembur).toLocaleString('id-ID')}` : ''}
                              {r.totalPotongan > 0 ? ` −Pot ${Math.round(r.totalPotongan).toLocaleString('id-ID')}` : ''}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeRincianAttachment}
                onChange={(e) => setIncludeRincianAttachment(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
              />
              <span>Sertakan Surat Pengajuan, Perhitungan Gaji per Divisi &amp; Rincian Lembur (Hal. 2+ PDF / Excel)</span>
            </label>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold">{selectedItems.length}</span> karyawan dipilih · Total BBK:{' '}
              <span className="font-mono font-black text-slate-900 dark:text-white text-sm">
                Rp {grandTotal.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleExportXlsx}
                disabled={selectedItems.length === 0}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131d31] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Excel BBK + Rincian</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={selectedItems.length === 0}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Unduh PDF BBK</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
