import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Share2,
  MessageSquare,
  Mail,
  Settings,
  Copy,
  Check,
  Send,
  ExternalLink,
  Download,
  Loader2,
  Plus,
  Trash2,
  Users,
  Phone,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { PenerimaanProduksiItem, ProductItem } from '../../types';
import { MatrixProductBlock } from './ProduksiSpreadsheetView';
import {
  ProduksiShareSettings,
  ProduksiShareWaPreset,
  getCachedProduksiShareSettingsSync,
  fetchProduksiShareSettings,
  saveProduksiShareSettings,
  buildMatrixBlocksFromProduksiItems,
  buildProduksiWaMessage,
  buildProduksiEmailPayload,
  parseTargetList,
  sendProduksiShareViaFonnte,
  sendProduksiShareViaGasEmail,
  formatIsoDateShortId,
} from '../../services/produksiShareService';
import { getFonnteConfig, normalizeWhatsAppNumber } from '../../services/whatsapp';
import { exportProduksiToModernExcel } from '../../utils/excelProduksiExporter';
import { sortMatrixBlocksNewestFirst } from '../../services/gasProduksiSync';

export interface ProduksiShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  dataList: PenerimaanProduksiItem[];
  productCatalog?: ProductItem[];
  initialKategori?: 'CMT' | 'Kargo';
  initialSj?: string;
  initialTab?: 'wa' | 'email' | 'settings';
  initialBlocks?: MatrixProductBlock[];
  actorName?: string;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

type ScopeMode = 'sj' | 'date' | 'all' | 'custom_blocks';

export const ProduksiShareModal: React.FC<ProduksiShareModalProps> = ({
  isOpen,
  onClose,
  dataList,
  productCatalog = [],
  initialKategori = 'CMT',
  initialSj = '',
  initialTab = 'wa',
  initialBlocks,
  actorName = 'Admin',
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<'wa' | 'email' | 'settings'>(initialTab);
  const [kategoriTab, setKategoriTab] = useState<'CMT' | 'Kargo'>(initialKategori);
  const [scopeMode, setScopeMode] = useState<ScopeMode>('sj');
  const [selectedSjs, setSelectedSjs] = useState<string[]>([]);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  const [settings, setSettings] = useState<ProduksiShareSettings>(() =>
    getCachedProduksiShareSettingsSync()
  );
  const [loadingSettings, setLoadingSettings] = useState(false);

  // WA Tab state
  const [waManualTarget, setWaManualTarget] = useState('');
  const [selectedPresetTargets, setSelectedPresetTargets] = useState<string[]>([]);
  const [waMessageDraft, setWaMessageDraft] = useState('');
  const [waDraftDirty, setWaDraftDirty] = useState(false);
  const [extraNote, setExtraNote] = useState('');
  const [copiedWa, setCopiedWa] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);

  // Email Tab state
  const [emailToInput, setEmailToInput] = useState('');
  const [emailCcInput, setEmailCcInput] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailSubjectDirty, setEmailSubjectDirty] = useState(false);
  const [attachExcel, setAttachExcel] = useState(true);
  const [includeExcelImages, setIncludeExcelImages] = useState(true);
  const [showEmailPreview, setShowEmailPreview] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');

  // Settings Tab draft state
  const [settingsDraft, setSettingsDraft] = useState<ProduksiShareSettings>(settings);
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [newPresetTarget, setNewPresetTarget] = useState('');
  const [newPresetType, setNewPresetType] = useState<'phone' | 'group'>('phone');
  const [newPresetScope, setNewPresetScope] = useState<'ALL' | 'CMT' | 'Kargo'>('ALL');
  const [savingSettings, setSavingSettings] = useState(false);

  const fonnteCfg = useMemo(() => getFonnteConfig(), [isOpen]);

  // Reset saat modal dibuka
  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setKategoriTab(initialKategori);
    setExtraNote('');
    setWaDraftDirty(false);
    setEmailSubjectDirty(false);
    setProgressMsg('');

    if (initialBlocks && initialBlocks.length > 0) {
      setScopeMode('custom_blocks');
    } else if (initialSj) {
      setScopeMode('sj');
      setSelectedSjs([initialSj.trim().toUpperCase()]);
    } else {
      setScopeMode('date');
    }

    setLoadingSettings(true);
    fetchProduksiShareSettings(false)
      .then((loaded) => {
        setSettings(loaded);
        setSettingsDraft(loaded);
        setIncludeExcelImages(
          loaded.include_excel_images !== undefined ? loaded.include_excel_images : true
        );
      })
      .finally(() => setLoadingSettings(false));
  }, [isOpen, initialKategori, initialSj, initialTab, initialBlocks]);

  // Item terfilter kategori
  const kategoriItems = useMemo(() => {
    if (!isOpen) return [];
    const isCMT = kategoriTab === 'CMT';
    return (dataList || []).filter((it) => {
      const kat = String(it.kategori || '').trim().toLowerCase();
      if (isCMT) return kat.includes('cmt') || kat.includes('lokal') || !kat;
      return kat.includes('kargo');
    });
  }, [isOpen, dataList, kategoriTab]);

  const availableSjs = useMemo(() => {
    if (!isOpen) return [];
    const map = new Map<string, { sj: string; date: string; pcs: number }>();
    kategoriItems.forEach((it) => {
      const sj = String(it.no_surat_jalan || '').trim().toUpperCase();
      if (!sj || sj.startsWith('RETUR-')) return;
      const cur = map.get(sj) || { sj, date: it.tanggal_penerimaan || '', pcs: 0 };
      cur.pcs += Number(it.qty) || 0;
      if (it.tanggal_penerimaan && (!cur.date || it.tanggal_penerimaan > cur.date)) {
        cur.date = it.tanggal_penerimaan;
      }
      map.set(sj, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [isOpen, kategoriItems]);

  const availableDates = useMemo(() => {
    if (!isOpen) return [];
    const map = new Map<string, number>();
    kategoriItems.forEach((it) => {
      const d = (it.tanggal_penerimaan || '').trim();
      if (!d) return;
      map.set(d, (map.get(d) || 0) + (Number(it.qty) || 0));
    });
    return Array.from(map.entries())
      .map(([date, pcs]) => ({ date, pcs }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [isOpen, kategoriItems]);

  // Set default date/SJ pilihan saat berganti kategori jika belum terpilih
  useEffect(() => {
    if (!isOpen) return;
    if (scopeMode === 'sj' && selectedSjs.length === 0 && availableSjs.length > 0) {
      setSelectedSjs([availableSjs[0].sj]);
    }
    if (scopeMode === 'date' && selectedDates.length === 0 && availableDates.length > 0) {
      setSelectedDates([availableDates[0].date]);
    }
  }, [isOpen, scopeMode, availableSjs, availableDates]);

  // Apply default target WA & Email saat settings atau kategori berubah
  useEffect(() => {
    if (!isOpen) return;
    const defWa =
      kategoriTab === 'Kargo' ? settings.default_wa_target_kargo : settings.default_wa_target_cmt;
    const defTo =
      kategoriTab === 'Kargo' ? settings.default_email_to_kargo : settings.default_email_to_cmt;
    const defCc =
      kategoriTab === 'Kargo' ? settings.default_email_cc_kargo : settings.default_email_cc_cmt;

    setSelectedPresetTargets(parseTargetList(defWa));
    setEmailToInput(defTo || '');
    setEmailCcInput(defCc || '');
  }, [isOpen, kategoriTab, settings]);

  // Hitung blocks & metadata aktif
  const { activeBlocks, shareMeta } = useMemo(() => {
    if (!isOpen) {
      return {
        activeBlocks: [] as MatrixProductBlock[],
        shareMeta: {
          kategoriTab,
          scopeLabel: '',
          tanggalLabel: '-',
          sjList: [] as string[],
          extraNote,
          actorName,
        },
      };
    }
    let blocks: MatrixProductBlock[] = [];
    let sjList: string[] = [];
    let dateStrings: string[] = [];
    let scopeLabel = '';

    if (scopeMode === 'custom_blocks' && initialBlocks && initialBlocks.length > 0) {
      blocks = sortMatrixBlocksNewestFirst(initialBlocks);
      const sjSet = new Set<string>();
      const dtSet = new Set<string>();
      blocks.forEach((b) => {
        b.distinctSjs.forEach((s) => {
          sjSet.add(s.no_surat_jalan);
          if (s.tanggal) dtSet.add(s.tanggal);
        });
      });
      sjList = Array.from(sjSet);
      dateStrings = Array.from(dtSet).sort();
      scopeLabel = blocks.length === 1 ? `Kode ${blocks[0].code}` : `${blocks.length} Kode Terpilih`;
    } else {
      let filtered = kategoriItems;
      if (scopeMode === 'sj') {
        const sjSet = new Set(selectedSjs.map((s) => s.toUpperCase()));
        filtered = kategoriItems.filter((it) =>
          sjSet.has(String(it.no_surat_jalan || '').trim().toUpperCase())
        );
        sjList = selectedSjs;
        scopeLabel = selectedSjs.length > 0 ? selectedSjs.join(', ') : 'Pilih Surat Jalan';
      } else if (scopeMode === 'date') {
        const dtSet = new Set(selectedDates);
        filtered = kategoriItems.filter((it) => dtSet.has((it.tanggal_penerimaan || '').trim()));
        dateStrings = [...selectedDates].sort();
        scopeLabel =
          selectedDates.length > 0
            ? selectedDates.map(formatIsoDateShortId).join(', ')
            : 'Pilih Tanggal';
      } else {
        scopeLabel = `Semua Data ${kategoriTab === 'Kargo' ? 'Kargo' : 'Lokal CMT'}`;
      }

      blocks = buildMatrixBlocksFromProduksiItems(filtered, productCatalog, kategoriTab);

      const sjFound = new Set<string>(sjList);
      const dtFound = new Set<string>(dateStrings);
      filtered.forEach((it) => {
        const sj = String(it.no_surat_jalan || '').trim().toUpperCase();
        if (sj && !sj.startsWith('RETUR-')) sjFound.add(sj);
        if (it.tanggal_penerimaan) dtFound.add(it.tanggal_penerimaan);
      });
      sjList = Array.from(sjFound);
      dateStrings = Array.from(dtFound).sort();
    }

    const tanggalLabel =
      dateStrings.length === 0
        ? '-'
        : dateStrings.length === 1
          ? formatIsoDateShortId(dateStrings[0])
          : `${formatIsoDateShortId(dateStrings[0])} – ${formatIsoDateShortId(dateStrings[dateStrings.length - 1])}`;

    return {
      activeBlocks: blocks,
      shareMeta: {
        kategoriTab,
        scopeLabel,
        tanggalLabel,
        sjList,
        extraNote,
        actorName,
      },
    };
  }, [
    isOpen,
    scopeMode,
    initialBlocks,
    kategoriItems,
    selectedSjs,
    selectedDates,
    kategoriTab,
    productCatalog,
    extraNote,
    actorName,
  ]);

  // Regenerate WA draft when blocks/note change unless user edited text manually
  useEffect(() => {
    if (!isOpen || waDraftDirty) return;
    setWaMessageDraft(buildProduksiWaMessage(activeBlocks, shareMeta));
  }, [isOpen, activeBlocks, shareMeta, waDraftDirty]);

  const emailPayload = useMemo<ReturnType<typeof buildProduksiEmailPayload>>(
    () =>
      isOpen
        ? buildProduksiEmailPayload(activeBlocks, shareMeta, settings)
        : {
            subject: '',
            htmlBody: '',
            emailHtmlBody: '',
            inlineImageUrls: {},
            excelFileName: '',
          },
    [isOpen, activeBlocks, shareMeta, settings]
  );

  useEffect(() => {
    if (!isOpen || emailSubjectDirty) return;
    setEmailSubject(emailPayload.subject);
  }, [isOpen, emailPayload.subject, emailSubjectDirty]);

  if (!isOpen) return null;

  const visiblePresets = settings.wa_presets.filter(
    (p) => !p.categoryScope || p.categoryScope === 'ALL' || p.categoryScope === kategoriTab
  );

  const combinedWaTargets = Array.from(
    new Set([...selectedPresetTargets, ...parseTargetList(waManualTarget)])
  );

  const firstPhoneTargetForWaMe = combinedWaTargets.find((t) => !t.includes('@g.us'));

  const totalPcsActive = activeBlocks.reduce((s, b) => s + (Number(b.totalDatang) || 0), 0);

  const handleTogglePresetTarget = (target: string) => {
    setSelectedPresetTargets((prev) =>
      prev.includes(target) ? prev.filter((t) => t !== target) : [...prev, target]
    );
  };

  const handleCopyWaText = async () => {
    const text = waMessageDraft.trim();
    if (!text) {
      onShowToast('Pesan WhatsApp masih kosong.', 'warning');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      onShowToast('Teks penerimaan disalin ke clipboard. Siap ditempel ke WhatsApp.', 'success');
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      onShowToast('Gagal menyalin otomatis. Silakan blok dan salin teks secara manual.', 'error');
    }
  };

  const handleOpenWaManual = () => {
    const text = waMessageDraft.trim();
    if (!text) {
      onShowToast('Pesan WhatsApp masih kosong.', 'warning');
      return;
    }
    if (firstPhoneTargetForWaMe) {
      const cleanPhone = normalizeWhatsAppNumber(firstPhoneTargetForWaMe) || firstPhoneTargetForWaMe;
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    }
  };

  const handleSendFonnte = async () => {
    if (activeBlocks.length === 0) {
      onShowToast('Pilih minimal 1 Surat Jalan atau Tanggal yang memiliki data.', 'warning');
      return;
    }
    if (combinedWaTargets.length === 0) {
      onShowToast(
        'Pilih kontak/grup default atau ketik nomor WhatsApp / ID Grup (@g.us) terlebih dahulu.',
        'warning'
      );
      return;
    }
    if (!waMessageDraft.trim()) {
      onShowToast('Isi pesan WhatsApp tidak boleh kosong.', 'warning');
      return;
    }

    setSendingWa(true);
    try {
      const res = await sendProduksiShareViaFonnte(combinedWaTargets, waMessageDraft);
      if (res.successCount > 0 && res.failCount === 0) {
        onShowToast(
          `Pesan WhatsApp terkirim ke ${res.successCount} tujuan melalui Bot Fonnte.`,
          'success'
        );
      } else if (res.successCount > 0) {
        const firstErr = res.results.find((r) => !r.success)?.message || 'Sebagian gagal';
        onShowToast(
          `Terkirim ke ${res.successCount} tujuan, gagal ${res.failCount} (${firstErr}).`,
          'warning'
        );
      } else {
        const firstErr = res.results[0]?.message || 'Gagal mengirim pesan via Fonnte.';
        onShowToast(firstErr, 'error');
      }
    } finally {
      setSendingWa(false);
    }
  };

  const handleDownloadExcelOnly = async () => {
    if (activeBlocks.length === 0) {
      onShowToast('Tidak ada data untuk diunduh.', 'warning');
      return;
    }
    setDownloadingExcel(true);
    setProgressMsg('Menyiapkan file Excel spreadsheet...');
    try {
      await exportProduksiToModernExcel(
        activeBlocks,
        kategoriTab,
        (msg) => setProgressMsg(msg),
        { includeImages: includeExcelImages }
      );
      onShowToast('File Excel (.xlsx) berhasil diunduh.', 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengunduh Excel.', 'error');
    } finally {
      setDownloadingExcel(false);
      setProgressMsg('');
    }
  };

  const handleSendEmailGas = async () => {
    if (activeBlocks.length === 0) {
      onShowToast('Pilih minimal 1 Surat Jalan atau Tanggal yang memiliki data.', 'warning');
      return;
    }
    const toList = parseTargetList(emailToInput).filter((e) => e.includes('@'));
    const ccList = parseTargetList(emailCcInput).filter((e) => e.includes('@'));
    if (toList.length === 0) {
      onShowToast('Masukkan minimal 1 alamat email tujuan (Kepada) yang valid.', 'warning');
      return;
    }

    setSendingEmail(true);
    setProgressMsg('Menyiapkan email & lampiran Excel...');
    try {
      const res = await sendProduksiShareViaGasEmail({
        blocks: activeBlocks,
        meta: shareMeta,
        to: toList,
        cc: ccList,
        subject: emailSubject.trim() || emailPayload.subject,
        htmlBody: emailPayload.htmlBody,
        emailHtmlBody: emailPayload.emailHtmlBody,
        inlineImageUrls: emailPayload.inlineImageUrls,
        excelFileName: emailPayload.excelFileName,
        attachExcel,
        includeImages: includeExcelImages,
        settings,
        onProgress: (m) => setProgressMsg(m),
      });
      if (res.success) {
        onShowToast(res.message, 'success');
      } else {
        onShowToast(res.message, 'error');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim email via GAS.', 'error');
    } finally {
      setSendingEmail(false);
      setProgressMsg('');
    }
  };

  const handleAddWaPreset = () => {
    const label = newPresetLabel.trim();
    const target = newPresetTarget.trim();
    if (!target) {
      onShowToast('Isi nomor WhatsApp atau ID Grup (@g.us) terlebih dahulu.', 'warning');
      return;
    }
    const cleanTarget = normalizeWhatsAppNumber(target) || target;
    const isGroup = newPresetType === 'group' || cleanTarget.includes('@g.us');
    const entry: ProduksiShareWaPreset = {
      id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: label || (isGroup ? `Grup ${cleanTarget.slice(0, 12)}` : cleanTarget),
      target: cleanTarget,
      type: isGroup ? 'group' : 'phone',
      categoryScope: newPresetScope,
    };
    setSettingsDraft((prev) => ({
      ...prev,
      wa_presets: [...prev.wa_presets, entry],
    }));
    setNewPresetLabel('');
    setNewPresetTarget('');
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const saved = await saveProduksiShareSettings(settingsDraft, actorName);
      setSettings(saved);
      setSettingsDraft(saved);
      setIncludeExcelImages(saved.include_excel_images);
      onShowToast('Pengaturan default Share WA & Email berhasil disimpan.', 'success');
      setActiveTab('wa');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Share2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                Bagikan Data Penerimaan Produksi
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {kategoriTab === 'Kargo' ? 'Kargo' : 'Lokal CMT'} · {activeBlocks.length} kode ({totalPcsActive.toLocaleString('id-ID')} pcs)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 pt-2.5 pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('wa')}
            className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'wa'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" /> WhatsApp (Bot Fonnte & Copas)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('email')}
            className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'email'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Mail className="w-3.5 h-3.5" /> Email Otomatis + Excel
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 whitespace-nowrap ml-auto ${
              activeTab === 'settings'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Settings className="w-3.5 h-3.5" /> Setup Default
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 text-xs">
          {/* Pilihan Cakupan Data (tampil di tab WA & Email) */}
          {activeTab !== 'settings' && (
            <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setKategoriTab('CMT');
                      if (scopeMode === 'custom_blocks') setScopeMode('sj');
                      setSelectedSjs([]);
                      setSelectedDates([]);
                      setWaDraftDirty(false);
                      setEmailSubjectDirty(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      kategoriTab === 'CMT'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Lokal CMT
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setKategoriTab('Kargo');
                      if (scopeMode === 'custom_blocks') setScopeMode('sj');
                      setSelectedSjs([]);
                      setSelectedDates([]);
                      setWaDraftDirty(false);
                      setEmailSubjectDirty(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      kategoriTab === 'Kargo'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Kargo
                  </button>
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  {initialBlocks && initialBlocks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScopeMode('custom_blocks')}
                      className={`px-2 py-1 rounded-lg font-semibold ${
                        scopeMode === 'custom_blocks'
                          ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700'
                          : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Kode Terpilih ({initialBlocks.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('sj');
                      setWaDraftDirty(false);
                      setEmailSubjectDirty(false);
                    }}
                    className={`px-2 py-1 rounded-lg font-semibold ${
                      scopeMode === 'sj'
                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Per Surat Jalan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('date');
                      setWaDraftDirty(false);
                      setEmailSubjectDirty(false);
                    }}
                    className={`px-2 py-1 rounded-lg font-semibold ${
                      scopeMode === 'date'
                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Per Tanggal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('all');
                      setWaDraftDirty(false);
                      setEmailSubjectDirty(false);
                    }}
                    className={`px-2 py-1 rounded-lg font-semibold ${
                      scopeMode === 'all'
                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Semua
                  </button>
                </div>
              </div>

              {scopeMode === 'sj' && (
                <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5 pt-1">
                  {availableSjs.length === 0 ? (
                    <span className="text-[11px] text-slate-400">
                      Belum ada Surat Jalan untuk kategori {kategoriTab}.
                    </span>
                  ) : (
                    availableSjs.slice(0, 40).map((item) => {
                      const active = selectedSjs.includes(item.sj);
                      return (
                        <button
                          key={item.sj}
                          type="button"
                          onClick={() => {
                            setSelectedSjs((prev) =>
                              prev.includes(item.sj)
                                ? prev.filter((s) => s !== item.sj)
                                : [...prev, item.sj]
                            );
                            setWaDraftDirty(false);
                            setEmailSubjectDirty(false);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-mono ${
                            active
                              ? 'bg-indigo-600 border-indigo-600 text-white font-bold'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {item.sj} ({item.pcs})
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {scopeMode === 'date' && (
                <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5 pt-1">
                  {availableDates.length === 0 ? (
                    <span className="text-[11px] text-slate-400">
                      Belum ada tanggal penerimaan untuk {kategoriTab}.
                    </span>
                  ) : (
                    availableDates.slice(0, 30).map((item) => {
                      const active = selectedDates.includes(item.date);
                      return (
                        <button
                          key={item.date}
                          type="button"
                          onClick={() => {
                            setSelectedDates((prev) =>
                              prev.includes(item.date)
                                ? prev.filter((d) => d !== item.date)
                                : [...prev, item.date]
                            );
                            setWaDraftDirty(false);
                            setEmailSubjectDirty(false);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] ${
                            active
                              ? 'bg-indigo-600 border-indigo-600 text-white font-bold'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {formatIsoDateShortId(item.date)} ({item.pcs} pcs)
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={extraNote}
                  onChange={(e) => {
                    setExtraNote(e.target.value);
                    setWaDraftDirty(false);
                  }}
                  placeholder="Catatan tambahan opsional untuk pesan WA / Email..."
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11.5px]"
                />
              </div>
            </div>
          )}

          {/* TAB 1: WHATSAPP */}
          {activeTab === 'wa' && (
            <div className="space-y-3">
              {/* Status Bot Fonnte */}
              <div
                className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                  fonnteCfg.token
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {fonnteCfg.token ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Bot Fonnte aktif dan siap kirim otomatis ke No. HP maupun Grup WA.</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        Token Bot Fonnte belum diisi di Pengaturan Sistem. Anda tetap bisa pakai{' '}
                        <b>Salin Teks (Copas)</b> atau <b>Buka wa.me</b>.
                      </span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="font-bold underline cursor-pointer shrink-0"
                >
                  Atur Default WA
                </button>
              </div>

              {/* Tujuan Preset & Default */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700 dark:text-slate-200">
                    Tujuan Tersimpan (No. HP &amp; Grup WA)
                  </label>
                  {loadingSettings && <span className="text-[10px] text-slate-400">Memuat setup...</span>}
                </div>
                {visiblePresets.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {visiblePresets.map((p) => {
                      const selected = selectedPresetTargets.includes(p.target);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleTogglePresetTarget(p.target)}
                          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition ${
                            selected
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {p.type === 'group' ? (
                            <Users className="w-3 h-3 shrink-0" />
                          ) : (
                            <Phone className="w-3 h-3 shrink-0" />
                          )}
                          <span>{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Belum ada daftar kontak/grup tersimpan. Tambahkan di tab <b>Setup Default</b> agar bisa dipilih 1 klik.
                  </div>
                )}
              </div>

              {/* Input Manual No HP / ID Grup */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Tujuan Tambahan / Manual (No. HP atau ID Grup Fonnte)
                </label>
                <input
                  type="text"
                  value={waManualTarget}
                  onChange={(e) => setWaManualTarget(e.target.value)}
                  placeholder="Contoh: 081234567890 atau 12036302...@g.us (pisahkan koma untuk multi tujuan)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                />
                {combinedWaTargets.length > 0 && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Total tujuan aktif: <b>{combinedWaTargets.length}</b> ({combinedWaTargets.join(', ')})
                  </div>
                )}
              </div>

              {/* Pratinjau & Edit Pesan WA + Copas */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 dark:text-slate-200">
                    Isi Pesan WhatsApp (Dapat diedit sebelum kirim / copas)
                  </label>
                  {waDraftDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setWaDraftDirty(false);
                        setWaMessageDraft(buildProduksiWaMessage(activeBlocks, shareMeta));
                      }}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Reset ke Format Standar
                    </button>
                  )}
                </div>
                <textarea
                  rows={8}
                  value={waMessageDraft}
                  onChange={(e) => {
                    setWaMessageDraft(e.target.value);
                    setWaDraftDirty(true);
                  }}
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 font-mono text-[11.5px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}

          {/* TAB 2: EMAIL GAS + EXCEL */}
          {activeTab === 'email' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Kepada (To — pisahkan dengan koma)
                  </label>
                  <input
                    type="text"
                    value={emailToInput}
                    onChange={(e) => setEmailToInput(e.target.value)}
                    placeholder="buyer@contoh.com, finance@contoh.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    CC Email (Opsional — pisahkan koma)
                  </label>
                  <input
                    type="text"
                    value={emailCcInput}
                    onChange={(e) => setEmailCcInput(e.target.value)}
                    placeholder="owner@contoh.com, gudang@contoh.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Subjek Email
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => {
                    setEmailSubject(e.target.value);
                    setEmailSubjectDirty(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                />
              </div>

              {/* Opsi Lampiran Excel Spreadsheet */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        Lampiran: {emailPayload.excelFileName}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        Format Excel spreadsheet rapi + ringkasan tabel tercantum langsung di badan email
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingExcel || activeBlocks.length === 0}
                    onClick={handleDownloadExcelOnly}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh Excel
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={attachExcel}
                      onChange={(e) => setAttachExcel(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Lampirkan file Excel (.xlsx)</span>
                  </label>
                  {attachExcel && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={includeExcelImages}
                        onChange={(e) => setIncludeExcelImages(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Sertakan foto produk di Excel (ukuran file lebih besar)</span>
                    </label>
                  )}
                </div>
              </div>

              {/* Toggle Pratinjau Badan Email */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowEmailPreview((v) => !v)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  <span>Pratinjau Isi &amp; Tabel Spreadsheet di Badan Email</span>
                  {showEmailPreview ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {showEmailPreview && (
                  <div className="max-h-72 overflow-auto bg-white p-2 border-t border-slate-200 dark:border-slate-800">
                    <div dangerouslySetInnerHTML={{ __html: emailPayload.htmlBody }} />
                  </div>
                )}
              </div>

              {progressMsg && (
                <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> {progressMsg}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SETUP DEFAULT WA & EMAIL */}
          {activeTab === 'settings' && (
            <div className="space-y-4">
              {/* Daftar Kontak/Grup WA Tersimpan */}
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div>
                  <div className="font-extrabold text-slate-900 dark:text-white">
                    Daftar Kontak &amp; Grup WhatsApp (Bot Fonnte)
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Simpan nomor HP maupun ID Grup WhatsApp (<span className="font-mono">120363...@g.us</span>) agar bisa dipilih cepat saat share.
                  </p>
                </div>

                {settingsDraft.wa_presets.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                    {settingsDraft.wa_presets.map((p) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                            {p.type === 'group' ? (
                              <Users className="w-3.5 h-3.5 text-indigo-500" />
                            ) : (
                              <Phone className="w-3.5 h-3.5 text-emerald-500" />
                            )}
                            <span>{p.label}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                              {p.categoryScope || 'ALL'}
                            </span>
                          </div>
                          <div className="font-mono text-slate-500 truncate">{p.target}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              wa_presets: prev.wa_presets.filter((x) => x.id !== p.id),
                            }))
                          }
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Hapus tujuan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                  <input
                    type="text"
                    value={newPresetLabel}
                    onChange={(e) => setNewPresetLabel(e.target.value)}
                    placeholder="Label (mis: Grup Gudang)"
                    className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    value={newPresetTarget}
                    onChange={(e) => setNewPresetTarget(e.target.value)}
                    placeholder="0812... atau 120363...@g.us"
                    className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                  />
                  <select
                    value={newPresetType}
                    onChange={(e) => setNewPresetType(e.target.value as 'phone' | 'group')}
                    className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  >
                    <option value="phone">No. HP</option>
                    <option value="group">Grup WA</option>
                  </select>
                  <select
                    value={newPresetScope}
                    onChange={(e) => setNewPresetScope(e.target.value as 'ALL' | 'CMT' | 'Kargo')}
                    className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  >
                    <option value="ALL">Semua</option>
                    <option value="CMT">CMT</option>
                    <option value="Kargo">Kargo</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddWaPreset}
                    className="sm:col-span-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-bold flex items-center justify-center"
                    title="Tambah kontak/grup"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Default Tujuan per Kategori */}
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Default WA Lokal CMT
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.default_wa_target_cmt}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, default_wa_target_cmt: e.target.value }))
                    }
                    placeholder="No. HP / ID Grup (pisahkan koma)"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Default WA Kargo
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.default_wa_target_kargo}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, default_wa_target_kargo: e.target.value }))
                    }
                    placeholder="No. HP / ID Grup (pisahkan koma)"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Default Email To (Lokal CMT)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.default_email_to_cmt}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, default_email_to_cmt: e.target.value }))
                    }
                    placeholder="email1@..., email2@..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Default Email CC (Lokal CMT)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.default_email_cc_cmt}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, default_email_cc_cmt: e.target.value }))
                    }
                    placeholder="cc1@..., cc2@..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Default Email To (Kargo)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.default_email_to_kargo}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, default_email_to_kargo: e.target.value }))
                    }
                    placeholder="email1@..., email2@..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Default Email CC (Kargo)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.default_email_cc_kargo}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, default_email_cc_kargo: e.target.value }))
                    }
                    placeholder="cc1@..., cc2@..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Nama Pengirim Email
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.email_from_name}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, email_from_name: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Tanda Tangan Email
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.email_signature}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, email_signature: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    URL Webhook Google Apps Script (GAS Email)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.gas_email_url}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, gas_email_url: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-[11px]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={settingsDraft.include_excel_images}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          include_excel_images: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Default sertakan foto produk di dalam file Excel lampiran email</span>
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Tutup
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'wa' && (
              <>
                <button
                  type="button"
                  onClick={handleCopyWaText}
                  className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  {copiedWa ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Salin Teks (Copas)
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenWaManual}
                  className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Buka wa.me
                </button>
                <button
                  type="button"
                  disabled={sendingWa || activeBlocks.length === 0}
                  onClick={handleSendFonnte}
                  className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {sendingWa ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mengirim...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" /> Kirim via Bot Fonnte
                    </>
                  )}
                </button>
              </>
            )}

            {activeTab === 'email' && (
              <button
                type="button"
                disabled={sendingEmail || activeBlocks.length === 0}
                onClick={handleSendEmailGas}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {sendingEmail ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mengirim Email...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" /> Kirim Email Otomatis (GAS)
                  </>
                )}
              </button>
            )}

            {activeTab === 'settings' && (
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {savingSettings ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Menyimpan...
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" /> Simpan Pengaturan Default
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
