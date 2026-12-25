import React, { useState, useEffect, useMemo, useRef } from 'react';
import { lookupProductBySku } from '../../../utils/productLookup';
import * as XLSX from 'xlsx';
import {
  Upload,
  RefreshCw,
  Search,
  SlidersHorizontal,
  MoreHorizontal,
  Table2,
  LayoutGrid,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  PackageCheck,
  Mail,
  ScanBarcode,
  Plus,
  History,
  Settings,
  Download,
  Copy,
  X,
  Clock,
  Camera,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Banknote,
  PackageX,
} from 'lucide-react';
import { UserSession, ProductItem } from '../../../types';
import { partialSearchMatch } from '../../../utils/sortUtils';
import { playSuccessBeep, playErrorBeep } from '../../../services/audio';
import {
  OnlineReturnCase,
  ReturnCaseType,
  ReturnWmsStage,
  OnlineReturnImportPreview,
  OnlineReturnImportJob,
  SaveQcInspectionInput,
  RETURN_MARKETPLACE_LABELS,
  QC_MATCH_LABELS,
  QC_CONDITION_LABELS,
  QC_FOLLOW_UP_LABELS,
  analyzeCaseAlerts,
  parseReturnUploadFiles,
  buildOnlineReturnImportPreview,
  commitOnlineReturnImportPreview,
  fetchOnlineReturns,
  fetchOnlineReturnImportJobs,
  markReturnReceivedPhysically,
  markReturnDisputeNotReceived,
  saveReturnQcInspection,
  refreshReturnOrderComparison,
  createManualReturnCase,
  deleteOnlineReturnCase,
  sendOnlineReturnReportEmail,
} from '../../../services/onlineReturnsService';
import { OnlineReturnImportPreviewModal } from './OnlineReturnImportPreviewModal';
import { OnlineReturnQcModal } from './OnlineReturnQcModal';
import {
  OnlineReturnDetailModal,
  OnlineReturnEmailModal,
  OnlineReturnQuickScanModal,
  OnlineReturnSettingsModal,
} from './OnlineReturnDetailAndEmailModal';

export interface OnlineReturnsTabProps {
  mode: ReturnCaseType;
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onNotify: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onSwitchMode?: (mode: ReturnCaseType) => void;
}

type ReturnSubTabKey =
  | 'perlu_tindakan'
  | 'menunggu_paket'
  | 'sengketa'
  | 'tunggu_qc'
  | 'qc_bermasalah'
  | 'selesai'
  | 'dibatalkan'
  | 'semua';

type MarketplaceFilter = 'ALL' | 'shopee' | 'tiktok' | 'website' | 'woocommerce' | 'lazada' | 'lainnya';
type EmailFilter = 'ALL' | 'BELUM_EMAIL' | 'SUDAH_EMAIL';
type TypeFilter = 'ALL' | 'PARTIAL' | 'FULL' | 'DANA_SAJA';
type AlertFilter = 'ALL' | 'DELIVERED_UNRECEIVED' | 'URGENT_APPEAL';

const STAGE_BADGE_MAP: Record<ReturnWmsStage, { label: string; cls: string }> = {
  menunggu_paket: {
    label: 'Menunggu Paket',
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  terkirim_belum_diterima: {
    label: 'Terkirim · Belum Terima',
    cls: 'bg-rose-600 text-white border-rose-600',
  },
  belum_terima_sengketa: {
    label: 'Sengketa Belum Terima',
    cls: 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  diterima_fisik: {
    label: 'Diterima · Tunggu QC',
    cls: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  },
  qc_selesai: {
    label: 'QC Selesai · Siap Email',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  selesai_dilaporkan: {
    label: 'Selesai Dilaporkan',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  dana_saja: {
    label: 'Dana Saja (Tanpa Barang)',
    cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
  dibatalkan: {
    label: 'Dibatalkan',
    cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  },
};

const MARKETPLACE_ACCENT: Record<string, { borderLeft: string; badgeCls: string }> = {
  shopee: {
    borderLeft: 'border-l-4 border-l-orange-500',
    badgeCls: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  },
  tiktok: {
    borderLeft: 'border-l-4 border-l-rose-500',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  website: {
    borderLeft: 'border-l-4 border-l-cyan-500',
    badgeCls: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
  },
  woocommerce: {
    borderLeft: 'border-l-4 border-l-purple-500',
    badgeCls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
  lazada: {
    borderLeft: 'border-l-4 border-l-blue-500',
    badgeCls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  lainnya: {
    borderLeft: 'border-l-4 border-l-slate-400',
    badgeCls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

function formatRp(n: number): string {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  const sign = num < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(Math.round(num)).toLocaleString('id-ID')}`;
}

function formatDateCompact(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '-';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 16);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 16);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const OnlineReturnsTab: React.FC<OnlineReturnsTabProps> = ({
  mode,
  session = null,
  productCatalog = [],
  onNotify,
  onSwitchMode,
}) => {
  const actorName = session?.name || session?.username || 'Admin';

  const [allCases, setAllCases] = useState<OnlineReturnCase[]>([]);
  const [importJobs, setImportJobs] = useState<OnlineReturnImportJob[]>([]);
  const [storageMode, setStorageMode] = useState<'table' | 'system_docs'>('table');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [activeSubTab, setActiveSubTab] = useState<ReturnSubTabKey>('perlu_tindakan');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem('wms_online_returns_view_mode');
      if (saved === 'table' || saved === 'card') return saved;
      return window.innerWidth < 768 ? 'card' : 'table';
    }
    return 'table';
  });

  const handleSetViewMode = (m: 'table' | 'card') => {
    setViewMode(m);
    try {
      sessionStorage.setItem('wms_online_returns_view_mode', m);
    } catch {}
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [mpFilter, setMpFilter] = useState<MarketplaceFilter>('ALL');
  const [emailFilter, setEmailFilter] = useState<EmailFilter>('ALL');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [isUtilityOpen, setIsUtilityOpen] = useState(false);

  // Modals
  const [pendingPreview, setPendingPreview] = useState<OnlineReturnImportPreview | null>(null);
  const [savingImport, setSavingImport] = useState(false);
  const [qcModalCase, setQcModalCase] = useState<OnlineReturnCase | null>(null);
  const [detailCase, setDetailCase] = useState<OnlineReturnCase | null>(null);
  const [actionCase, setActionCase] = useState<OnlineReturnCase | null>(null);
  const [emailModalCases, setEmailModalCases] = useState<OnlineReturnCase[] | null>(null);
  const [showQuickScanModal, setShowQuickScanModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadData = async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    try {
      const [retRes, jobsRes] = await Promise.all([
        fetchOnlineReturns(force),
        fetchOnlineReturnImportJobs(force),
      ]);
      setAllCases(retRes.cases);
      setStorageMode(retRes.storageMode);
      setImportJobs(jobsRes);
    } catch (err: any) {
      onNotify(err?.message || 'Gagal memuat data pengembalian & gagal kirim', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [mode, activeSubTab]);

  // Data untuk tab aktif (refund vs failed_delivery)
  const modeCases = useMemo(
    () => allCases.filter((c) => c.case_type === mode),
    [allCases, mode]
  );

  // Precompute alert map O(1)
  const alertMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof analyzeCaseAlerts>>();
    const now = Date.now();
    for (const c of modeCases) {
      map.set(c.id, analyzeCaseAlerts(c, now));
    }
    return map;
  }, [modeCases]);

  const tabCounts = useMemo(() => {
    const counts: Record<ReturnSubTabKey, number> = {
      perlu_tindakan: 0,
      menunggu_paket: 0,
      sengketa: 0,
      tunggu_qc: 0,
      qc_bermasalah: 0,
      selesai: 0,
      dibatalkan: 0,
      semua: modeCases.length,
    };
    let deliveredUnreceived = 0;
    let urgentAppeal = 0;
    let emailPending = 0;

    for (const c of modeCases) {
      const als = alertMap.get(c.id) || [];
      if (als.some((a) => a.code === 'delivered_not_received')) deliveredUnreceived += 1;
      if (als.some((a) => a.code === 'urgent_appeal_deadline')) urgentAppeal += 1;
      if (als.some((a) => a.code === 'email_pending')) emailPending += 1;

      if (c.wms_stage === 'menunggu_paket') counts.menunggu_paket += 1;
      if (
        c.wms_stage === 'terkirim_belum_diterima' ||
        c.wms_stage === 'belum_terima_sengketa'
      ) {
        counts.sengketa += 1;
      }
      if (c.wms_stage === 'diterima_fisik') counts.tunggu_qc += 1;
      if (c.qc_overall_result === 'bermasalah' && c.wms_stage !== 'dibatalkan') {
        counts.qc_bermasalah += 1;
      }
      if (c.wms_stage === 'selesai_dilaporkan') counts.selesai += 1;
      if (c.wms_stage === 'dibatalkan') counts.dibatalkan += 1;

      const needsAction =
        c.wms_stage === 'terkirim_belum_diterima' ||
        c.wms_stage === 'belum_terima_sengketa' ||
        c.wms_stage === 'diterima_fisik' ||
        c.wms_stage === 'qc_selesai' ||
        als.some((a) => a.code === 'urgent_appeal_deadline' || a.code === 'refunded_unverified');
      if (needsAction) counts.perlu_tindakan += 1;
    }
    return { counts, deliveredUnreceived, urgentAppeal, emailPending };
  }, [modeCases, alertMap]);

  const filteredCases = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return modeCases.filter((c) => {
      const als = alertMap.get(c.id) || [];
      if (activeSubTab === 'perlu_tindakan') {
        const needsAction =
          c.wms_stage === 'terkirim_belum_diterima' ||
          c.wms_stage === 'belum_terima_sengketa' ||
          c.wms_stage === 'diterima_fisik' ||
          c.wms_stage === 'qc_selesai' ||
          als.some((a) => a.code === 'urgent_appeal_deadline' || a.code === 'refunded_unverified');
        if (!needsAction) return false;
      } else if (activeSubTab === 'menunggu_paket' && c.wms_stage !== 'menunggu_paket') {
        return false;
      } else if (
        activeSubTab === 'sengketa' &&
        c.wms_stage !== 'terkirim_belum_diterima' &&
        c.wms_stage !== 'belum_terima_sengketa'
      ) {
        return false;
      } else if (activeSubTab === 'tunggu_qc' && c.wms_stage !== 'diterima_fisik') {
        return false;
      } else if (
        activeSubTab === 'qc_bermasalah' &&
        (c.qc_overall_result !== 'bermasalah' || c.wms_stage === 'dibatalkan')
      ) {
        return false;
      } else if (activeSubTab === 'selesai' && c.wms_stage !== 'selesai_dilaporkan') {
        return false;
      } else if (activeSubTab === 'dibatalkan' && c.wms_stage !== 'dibatalkan') {
        return false;
      }

      if (mpFilter !== 'ALL' && c.marketplace !== mpFilter) return false;
      if (emailFilter === 'BELUM_EMAIL' && c.email_send_count > 0) return false;
      if (emailFilter === 'SUDAH_EMAIL' && c.email_send_count === 0) return false;
      if (typeFilter === 'PARTIAL' && !als.some((a) => a.code === 'partial_return')) return false;
      if (typeFilter === 'FULL' && als.some((a) => a.code === 'partial_return')) return false;
      if (typeFilter === 'DANA_SAJA' && !als.some((a) => a.code === 'refund_only')) return false;
      if (alertFilter === 'DELIVERED_UNRECEIVED' && !als.some((a) => a.code === 'delivered_not_received')) {
        return false;
      }
      if (alertFilter === 'URGENT_APPEAL' && !als.some((a) => a.code === 'urgent_appeal_deadline')) {
        return false;
      }

      if (dateFrom || dateTo) {
        const refDate = (c.return_requested_at || c.order_created_at || c.created_at || '').slice(0, 10);
        if (dateFrom && refDate && refDate < dateFrom) return false;
        if (dateTo && refDate && refDate > dateTo) return false;
      }

      if (q) {
        const hit = partialSearchMatch(
          searchTerm,
          c.order_no,
          c.return_no,
          c.return_tracking_no,
          c.forward_tracking_no,
          c.recipient_name,
          c.buyer_username,
          c.recipient_phone,
          ...c.return_items.flatMap((it) => [it.sku, it.nama_produk, (it as any).size])
        );
        if (!hit) return false;
      }
      return true;
    });
  }, [
    modeCases,
    alertMap,
    activeSubTab,
    mpFilter,
    emailFilter,
    typeFilter,
    alertFilter,
    dateFrom,
    dateTo,
    searchTerm,
  ]);

  const activeFilterCount =
    (mpFilter !== 'ALL' ? 1 : 0) +
    (emailFilter !== 'ALL' ? 1 : 0) +
    (typeFilter !== 'ALL' ? 1 : 0) +
    (alertFilter !== 'ALL' ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onNotify(`${label} disalin`, 'success');
    } catch {
      onNotify(`Gagal menyalin ${label}`, 'error');
    }
  };

  // Upload & Parse Shopee .zip / .xls / .xlsx
  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setRefreshing(true);
    try {
      const bundle = await parseReturnUploadFiles(files, productCatalog);
      const preview = buildOnlineReturnImportPreview(bundle, allCases, { actor: actorName });
      setPendingPreview(preview);
    } catch (err: any) {
      playErrorBeep();
      onNotify(err?.message || 'Gagal membaca file ekspor', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingPreview) return;
    setSavingImport(true);
    try {
      const res = await commitOnlineReturnImportPreview(pendingPreview, allCases, actorName);
      setAllCases(res.cases);
      setStorageMode(res.storageMode);
      setImportJobs((prev) => [res.job, ...prev].slice(0, 40));
      setPendingPreview(null);
      playSuccessBeep();

      const { summary } = res.job;
      onNotify(
        `Impor tersimpan: ${summary.newRefunds} Pengembalian Dana, ${summary.newFailedDeliveries} Pengiriman Gagal, ${summary.newlyDeliveredAlerts} alert terkirim belum diterima`,
        summary.newlyDeliveredAlerts > 0 ? 'warning' : 'success'
      );

      if (mode === 'refund' && summary.newRefunds === 0 && summary.newFailedDeliveries > 0 && onSwitchMode) {
        onSwitchMode('failed_delivery');
      } else if (mode === 'failed_delivery' && summary.newFailedDeliveries === 0 && summary.newRefunds > 0 && onSwitchMode) {
        onSwitchMode('refund');
      }
    } catch (err: any) {
      playErrorBeep();
      onNotify(err?.message || 'Gagal menyimpan data impor', 'error');
    } finally {
      setSavingImport(false);
    }
  };

  const handleMarkReceived = async (targets: OnlineReturnCase[], openQcAfter = false) => {
    if (!targets.length) return;
    setBusyAction(true);
    try {
      const nextAll = await markReturnReceivedPhysically(targets, allCases, actorName);
      setAllCases(nextAll);
      setSelectedIds(new Set());
      const updatedFirst = nextAll.find((c) => c.id === targets[0].id) || targets[0];
      if (detailCase && detailCase.id === updatedFirst.id) setDetailCase(updatedFirst);
      setActionCase(null);
      playSuccessBeep();
      onNotify(`${targets.length} paket ditandai sudah diterima fisik di gudang`, 'success');
      if (openQcAfter) {
        setQcModalCase(updatedFirst);
      }
    } catch (err: any) {
      playErrorBeep();
      onNotify(err?.message || 'Gagal memperbarui status penerimaan', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkDispute = async (target: OnlineReturnCase, note: string) => {
    setBusyAction(true);
    try {
      const nextAll = await markReturnDisputeNotReceived(target, allCases, actorName, note);
      setAllCases(nextAll);
      const updated = nextAll.find((c) => c.id === target.id) || null;
      if (detailCase && detailCase.id === target.id) setDetailCase(updated);
      setActionCase(null);
      playSuccessBeep();
      onNotify(`Kasus ${target.order_no} ditandai Sengketa Belum Terima`, 'warning');
    } catch (err: any) {
      onNotify(err?.message || 'Gagal menandai sengketa', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveQc = async (
    target: OnlineReturnCase,
    qcInput: SaveQcInspectionInput,
    openEmailAfter: boolean
  ) => {
    setBusyAction(true);
    try {
      const res = await saveReturnQcInspection(target, qcInput, allCases, actorName);
      setAllCases(res.updatedCases);
      if (detailCase && detailCase.id === target.id) setDetailCase(res.savedCase);
      setQcModalCase(null);
      playSuccessBeep();
      onNotify(`Hasil QC ${target.order_no} berhasil disimpan`, 'success');
      if (openEmailAfter) {
        setEmailModalCases([res.savedCase]);
      }
    } catch (err: any) {
      playErrorBeep();
      onNotify(err?.message || 'Gagal menyimpan hasil QC', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRefreshComparison = async (target: OnlineReturnCase) => {
    setBusyAction(true);
    try {
      const res = await refreshReturnOrderComparison(target, allCases, actorName);
      setAllCases(res.updatedCases);
      if (detailCase && detailCase.id === target.id) setDetailCase(res.savedCase);
      if (qcModalCase && qcModalCase.id === target.id) setQcModalCase(res.savedCase);
      onNotify(
        res.savedCase.original_order_snapshot?.found_in_wms
          ? `Komparasi order ${target.order_no} cocok (${res.savedCase.original_order_snapshot.total_qty} pcs)`
          : `Order ${target.order_no} belum ditemukan di tabel Pesanan Online`,
        res.savedCase.original_order_snapshot?.found_in_wms ? 'success' : 'info'
      );
    } catch (err: any) {
      onNotify(err?.message || 'Gagal menyegarkan komparasi pesanan', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendEmail = async (opts: { to: string[]; cc: string[]; subject: string }) => {
    if (!emailModalCases?.length) return;
    setSendingEmail(true);
    try {
      const res = await sendOnlineReturnReportEmail(emailModalCases, allCases, {
        ...opts,
        actor: actorName,
      });
      if (!res.sent) {
        playErrorBeep();
        onNotify(res.message, 'error');
        return;
      }
      setAllCases(res.updatedCases);
      if (detailCase) {
        const refreshed = res.updatedCases.find((c) => c.id === detailCase.id) || null;
        setDetailCase(refreshed);
      }
      setEmailModalCases(null);
      setSelectedIds(new Set());
      playSuccessBeep();
      onNotify(res.message, 'success');
    } catch (err: any) {
      playErrorBeep();
      onNotify(err?.message || 'Gagal mengirim email laporan', 'error');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleDeleteCase = async (target: OnlineReturnCase) => {
    if (!window.confirm(`Hapus data kasus ${target.order_no} (${target.return_no})?`)) return;
    setBusyAction(true);
    try {
      const nextAll = await deleteOnlineReturnCase(target.id, allCases, actorName);
      setAllCases(nextAll);
      setDetailCase(null);
      setActionCase(null);
      onNotify(`Kasus ${target.order_no} dihapus`, 'info');
    } catch (err: any) {
      onNotify(err?.message || 'Gagal menghapus data', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredCases.length === 0) {
      onNotify('Tidak ada data tampil untuk diekspor', 'warning');
      return;
    }
    const rows = filteredCases.flatMap((c) =>
      c.return_items.map((it, idx) => {
        const qi = c.qc_items[idx];
        return {
          'Jenis Kasus': c.case_type === 'failed_delivery' ? 'Pengiriman Gagal' : 'Pengembalian Dana',
          Marketplace: RETURN_MARKETPLACE_LABELS[c.marketplace] || c.marketplace,
          'No. Pengembalian': c.return_no,
          'No. Pesanan': c.order_no,
          'Status WMS': STAGE_BADGE_MAP[c.wms_stage]?.label || c.wms_stage,
          'Status Marketplace': c.marketplace_status,
          'Resi Pengembalian': c.return_tracking_no,
          'Resi Awal': c.forward_tracking_no,
          Customer: c.recipient_name || c.buyer_username,
          'No. HP': c.recipient_phone,
          SKU: it.sku,
          'Nama Produk': it.nama_produk,
          Size: it.size,
          'Qty Order Asli': c.original_order_snapshot?.found_in_wms
            ? c.original_order_snapshot.total_qty
            : '-',
          'Qty Diajukan': it.qty_return,
          'Qty Diterima QC': qi ? qi.received_qty : '-',
          'Kesesuaian QC': qi ? QC_MATCH_LABELS[qi.match_status] : '-',
          'Kondisi QC': qi ? QC_CONDITION_LABELS[qi.condition_status] : '-',
          'Petugas QC': c.qc_checker_name || '-',
          'Tindak Lanjut': c.qc_follow_up ? QC_FOLLOW_UP_LABELS[c.qc_follow_up] : '-',
          'Nilai Refund': c.refund_amount,
          'Email Terkirim': c.email_send_count > 0 ? c.email_sent_at : 'Belum',
        };
      })
    );
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, mode === 'failed_delivery' ? 'Gagal Kirim' : 'Pengembalian');
    XLSX.writeFile(
      wb,
      `WMS_${mode === 'failed_delivery' ? 'Pengiriman_Gagal' : 'Pengembalian_Dana'}_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    onNotify(`Berhasil ekspor ${rows.length} baris ke Excel`, 'success');
  };

  const renderPrimaryCta = (c: OnlineReturnCase, compact = false) => {
    const cls = compact
      ? 'w-full max-w-full px-2 py-1.5 rounded-lg text-[10.5px] font-bold whitespace-normal leading-tight text-center transition-colors'
      : 'flex-1 h-10 sm:h-9 px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-colors';

    if (c.wms_stage === 'dibatalkan') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDetailCase(c);
          }}
          className={`${cls} border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200`}
        >
          Detail
        </button>
      );
    }

    if (c.physical_receipt_status !== 'diterima_fisik' && c.wms_stage !== 'dana_saja') {
      return (
        <button
          type="button"
          disabled={busyAction}
          onClick={(e) => {
            e.stopPropagation();
            handleMarkReceived([c], false);
          }}
          title="Tandai paket fisik sudah diterima di gudang"
          className={`${cls} bg-indigo-600 hover:bg-indigo-700 text-white`}
        >
          {compact ? 'Terima' : 'Tandai Diterima'}
        </button>
      );
    }

    if (!c.qc_checked_at && c.wms_stage !== 'dana_saja') {
      return (
        <button
          type="button"
          disabled={busyAction}
          onClick={(e) => {
            e.stopPropagation();
            setQcModalCase(c);
          }}
          title="Unboxing & input hasil pengecekan QC"
          className={`${cls} bg-indigo-600 hover:bg-indigo-700 text-white`}
        >
          {compact ? 'Cek QC' : 'Unboxing & Cek QC'}
        </button>
      );
    }

    if (c.email_send_count === 0) {
      return (
        <button
          type="button"
          disabled={busyAction}
          onClick={(e) => {
            e.stopPropagation();
            setEmailModalCases([c]);
          }}
          title="Kirim email hasil penerimaan & pengecekan QC"
          className={`${cls} bg-indigo-600 hover:bg-indigo-700 text-white`}
        >
          {compact ? 'Kirim Email' : 'Kirim Email Laporan'}
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setDetailCase(c);
        }}
        className={`${cls} border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50`}
      >
        Detail
      </button>
    );
  };

  const subTabs: Array<{ key: ReturnSubTabKey; label: string; count: number; urgent?: boolean }> = [
    { key: 'perlu_tindakan', label: 'Perlu Tindakan', count: tabCounts.counts.perlu_tindakan, urgent: tabCounts.deliveredUnreceived > 0 },
    { key: 'menunggu_paket', label: 'Menunggu Paket', count: tabCounts.counts.menunggu_paket },
    { key: 'sengketa', label: 'Belum Terima / Sengketa', count: tabCounts.counts.sengketa, urgent: tabCounts.counts.sengketa > 0 },
    { key: 'tunggu_qc', label: 'Tunggu Unboxing QC', count: tabCounts.counts.tunggu_qc },
    { key: 'qc_bermasalah', label: 'QC Bermasalah', count: tabCounts.counts.qc_bermasalah },
    { key: 'selesai', label: 'Selesai', count: tabCounts.counts.selesai },
    { key: 'dibatalkan', label: 'Dibatalkan', count: tabCounts.counts.dibatalkan },
    { key: 'semua', label: 'Semua', count: tabCounts.counts.semua },
  ];

  const lastJob = importJobs[0];
  const titleLabel = mode === 'failed_delivery' ? 'Pengiriman Gagal (RTS)' : 'Pengembalian Dana & Barang';

  return (
    <div className="w-full max-w-full mx-auto px-0 sm:px-1 space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,.xlsx,.xls,.csv"
        multiple
        onChange={handleFilesSelected}
        className="hidden"
      />

      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {mode === 'failed_delivery' ? (
                <PackageX className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              ) : (
                <Banknote className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <h2 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                {titleLabel}
              </h2>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {modeCases.length.toLocaleString('id-ID')} kasus
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {lastJob ? (
                <>
                  Impor terakhir:{' '}
                  <b>
                    {new Date(lastJob.created_at).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </b>{' '}
                  · {lastJob.detected_types}
                </>
              ) : (
                'Unggah file ekspor (.zip / Excel) dari Shopee atau gunakan Scan / Input Manual untuk semua channel.'
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="py-1.5 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs flex items-center gap-1.5 h-9"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Impor Data (.zip / Excel)</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQuickScanModal(true)}
              className="py-1.5 px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 h-9"
            >
              <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
              <span>Scan / Terima Paket</span>
            </button>

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              title="Segarkan data terbaru"
              className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center justify-center"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIsUtilityOpen((v) => !v)}
                className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center"
                aria-label="Menu utilitas"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
              {isUtilityOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setIsUtilityOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-56 z-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityOpen(false);
                        setShowQuickScanModal(true);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" /> Input Kasus Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityOpen(false);
                        handleExportExcel();
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" /> Export Rekap Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityOpen(false);
                        setShowHistoryModal(true);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <History className="w-3.5 h-3.5" /> Riwayat Impor ({importJobs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityOpen(false);
                        setShowSettingsModal(true);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Settings className="w-3.5 h-3.5" /> Pengaturan Email & SQL
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 h-9">
              <button
                type="button"
                onClick={() => handleSetViewMode('table')}
                className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode('card')}
                className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors ${
                  viewMode === 'card'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kartu</span>
              </button>
            </div>
          </div>
        </div>

        {/* Smart Actionable Alert Banners */}
        {(tabCounts.deliveredUnreceived > 0 || tabCounts.urgentAppeal > 0 || tabCounts.emailPending > 0) && (
          <div className="flex flex-wrap gap-2">
            {tabCounts.deliveredUnreceived > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('sengketa');
                  setAlertFilter('DELIVERED_UNRECEIVED');
                }}
                className="flex-1 min-w-[250px] text-left flex items-center justify-between gap-2 p-2.5 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs"
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>
                    <b>{tabCounts.deliveredUnreceived} paket</b> berstatus Terkirim di Kurir, tapi belum diterima fisik di gudang!
                  </span>
                </div>
                <span className="font-bold underline shrink-0">Cek Paket</span>
              </button>
            )}
            {tabCounts.urgentAppeal > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('perlu_tindakan');
                  setAlertFilter('URGENT_APPEAL');
                }}
                className="flex-1 min-w-[230px] text-left flex items-center justify-between gap-2 p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <b>{tabCounts.urgentAppeal} kasus</b> mendekati / melewati Batas Banding!
                  </span>
                </div>
                <span className="font-bold underline shrink-0">Lihat</span>
              </button>
            )}
            {tabCounts.emailPending > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('perlu_tindakan');
                  setEmailFilter('BELUM_EMAIL');
                }}
                className="flex-1 min-w-[220px] text-left flex items-center justify-between gap-2 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    <b>{tabCounts.emailPending} hasil cek / sengketa</b> belum dikirim laporan email.
                  </span>
                </div>
                <span className="font-bold underline shrink-0">Filter</span>
              </button>
            )}
          </div>
        )}

        {/* Sub-Tabs (Unified Capsule Status Pills) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {subTabs.map((t) => {
            const active = activeSubTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setActiveSubTab(t.key);
                  setAlertFilter('ALL');
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  active
                    ? t.urgent
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : t.urgent
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                }`}
              >
                <span>{t.label}</span>
                <span className="tabular-nums opacity-80">({t.count})</span>
              </button>
            );
          })}
        </div>

        {/* Search & Filter Toggle */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari No. Pesanan, No. Pengembalian, Resi, Customer, atau SKU..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 ${
              showFilters || activeFilterCount > 0
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Filter Bar */}
        {showFilters && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
            <select
              value={mpFilter}
              onChange={(e) => setMpFilter(e.target.value as MarketplaceFilter)}
              className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
            >
              <option value="ALL">Semua Channel</option>
              <option value="shopee">Shopee</option>
              <option value="tiktok">TikTok/Tokopedia</option>
              <option value="website">Website</option>
              <option value="woocommerce">WooCommerce</option>
              <option value="lazada">Lazada</option>
              <option value="lainnya">Lainnya</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
            >
              <option value="ALL">Semua Tipe Retur</option>
              <option value="PARTIAL">Retur Sebagian Pesanan</option>
              <option value="FULL">Retur Seluruh Pesanan</option>
              <option value="DANA_SAJA">Pengembalian Dana Saja</option>
            </select>

            <select
              value={emailFilter}
              onChange={(e) => setEmailFilter(e.target.value as EmailFilter)}
              className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
            >
              <option value="ALL">Semua Status Email</option>
              <option value="BELUM_EMAIL">Belum Kirim Email</option>
              <option value="SUDAH_EMAIL">Sudah Kirim Email</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
            />

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMpFilter('ALL');
                  setEmailFilter('ALL');
                  setTypeFilter('ALL');
                  setAlertFilter('ALL');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="py-1.5 px-2.5 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
          </div>
        )}

        {/* Bulk Action Bar */}
        {selectedIds.size > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {selectedIds.size} kasus dipilih
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleMarkReceived(
                    filteredCases.filter((c) => selectedIds.has(c.id)),
                    false
                  )
                }
                className="py-1.5 px-3 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 font-bold flex items-center gap-1.5"
              >
                <PackageCheck className="w-3.5 h-3.5" /> Tandai Diterima ({selectedIds.size})
              </button>
              <button
                type="button"
                onClick={() =>
                  setEmailModalCases(filteredCases.filter((c) => selectedIds.has(c.id)))
                }
                className="py-1.5 px-3 rounded-lg bg-indigo-600 text-white font-bold flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" /> Kirim Email Rekap ({selectedIds.size})
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="space-y-2.5">
        {loading ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center text-xs text-slate-500">
            Memuat data {titleLabel}...
          </div>
        ) : filteredCases.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
            {mode === 'failed_delivery' ? (
              <PackageX className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            ) : (
              <Banknote className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            )}
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Belum ada data di tab ini
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Silakan unggah file ekspor Shopee (.zip / Excel) atau gunakan Scan / Terima Paket untuk mencatat paket masuk.
            </p>
          </div>
        ) : viewMode === 'table' ? (
          <>
            {/* Desktop 10-Column Table (Tema Pesanan, Tanpa Kolom Lokasi) */}
            <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 overflow-hidden shadow-2xs">
              <div className="w-full overflow-x-auto">
                <table className="w-full min-w-[1060px] lg:table-fixed text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-600 text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-2.5 w-[13%] sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-600">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={
                              filteredCases.length > 0 && selectedIds.size === filteredCases.length
                            }
                            onChange={(e) =>
                              setSelectedIds(
                                e.target.checked
                                  ? new Set(filteredCases.map((c) => c.id))
                                  : new Set()
                              )
                            }
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>No & Kasus</span>
                        </label>
                      </th>
                      <th className="py-2.5 px-2 w-[11%] border-r border-slate-200 dark:border-slate-700">Kurir & Resi</th>
                      <th className="py-2.5 px-2 w-[12.5%] border-r border-slate-200 dark:border-slate-700">Status & Alert</th>
                      <th className="py-2.5 px-2 w-[9.5%] border-r border-slate-200 dark:border-slate-700">Customer</th>
                      <th className="py-2.5 px-2 w-[9.5%] border-r border-slate-200 dark:border-slate-700">SKU</th>
                      <th className="py-2.5 px-2 w-[14.5%] border-r border-slate-200 dark:border-slate-700">Nama Produk</th>
                      <th className="py-2.5 px-1.5 w-[5.5%] text-center border-r border-slate-200 dark:border-slate-700">Qty</th>
                      <th className="py-2.5 px-2 w-[10%] border-r border-slate-200 dark:border-slate-700">Hasil Cek QC</th>
                      <th className="py-2.5 px-2 w-[6.5%] border-r border-slate-200 dark:border-slate-700">Nilai & Alasan</th>
                      <th className="py-2.5 px-2 w-[8%] text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="text-[11.5px]">
                    {filteredCases.map((c, idx) => {
                      const stageMeta = STAGE_BADGE_MAP[c.wms_stage] || STAGE_BADGE_MAP.menunggu_paket;
                      const accent = MARKETPLACE_ACCENT[c.marketplace] || MARKETPLACE_ACCENT.lainnya;
                      const als = alertMap.get(c.id) || [];
                      const isExpanded = expandedIds.has(c.id);
                      const items =
                        c.return_items.length > 0
                          ? isExpanded
                            ? c.return_items
                            : c.return_items.slice(0, 3)
                          : [
                              {
                                sku: '-',
                                sku_raw: '-',
                                nama_produk: 'Tidak ada item',
                                size: '-',
                                variation_raw: '',
                                qty_return: 0,
                                unit_price: 0,
                                is_master_mapped: false,
                              },
                            ];
                      const hasExpandRow = c.return_items.length > 3;
                      const rowSpanCount = items.length + (hasExpandRow ? 1 : 0);
                      const zebraBg =
                        idx % 2 === 1
                          ? 'bg-slate-50/70 dark:bg-slate-800/30'
                          : 'bg-white dark:bg-slate-900';
                      const stickyBg =
                        idx % 2 === 1 ? 'bg-slate-50 dark:bg-slate-800' : 'bg-white dark:bg-slate-900';
                      const snap = c.original_order_snapshot;
                      const totalRetQty = c.return_items.reduce((s, it) => s + it.qty_return, 0);
                      const isPartial = als.some((a) => a.code === 'partial_return');

                      return (
                        <React.Fragment key={c.id}>
                          {items.map((it, itemIdx) => {
                            const qcItem = c.qc_items[itemIdx];
                            return (
                              <tr
                                key={`${c.id}-${itemIdx}`}
                                onClick={() => setDetailCase(c)}
                                className={`${zebraBg} hover:bg-indigo-50/40 dark:hover:bg-slate-800/70 cursor-pointer transition-colors ${
                                  itemIdx === 0
                                    ? idx > 0
                                      ? 'border-t-2 border-slate-300 dark:border-slate-600'
                                      : ''
                                    : 'border-t border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                {itemIdx === 0 && (
                                  <>
                                    {/* 1. No & Kasus */}
                                    <td
                                      rowSpan={rowSpanCount}
                                      className={`py-2.5 px-2.5 align-top sticky left-0 z-10 ${stickyBg} border-r border-slate-300 dark:border-slate-700 ${accent.borderLeft}`}
                                    >
                                      <div className="flex items-start gap-1.5">
                                        <input
                                          type="checkbox"
                                          checked={selectedIds.has(c.id)}
                                          onClick={(e) => e.stopPropagation()}
                                          onChange={() =>
                                            setSelectedIds((prev) => {
                                              const next = new Set(prev);
                                              if (next.has(c.id)) next.delete(c.id);
                                              else next.add(c.id);
                                              return next;
                                            })
                                          }
                                          className="mt-0.5 rounded border-slate-300 text-indigo-600 shrink-0"
                                        />
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="font-mono text-[10px] font-bold text-slate-400">
                                              #{idx + 1}
                                            </span>
                                            <span
                                              className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold border ${accent.badgeCls}`}
                                            >
                                              {RETURN_MARKETPLACE_LABELS[c.marketplace] || c.marketplace}
                                            </span>
                                          </div>
                                          <div className="font-mono font-bold text-[11px] text-slate-900 dark:text-white break-all">
                                            {c.order_no}
                                          </div>
                                          {c.return_no && c.return_no !== `RTS-${c.order_no}` && (
                                            <div className="font-mono text-[9.5px] text-indigo-600 dark:text-indigo-400 break-all">
                                              {c.return_no}
                                            </div>
                                          )}
                                          <div className="text-[9.5px] text-slate-400 font-mono">
                                            {formatDateCompact(c.return_requested_at || c.order_created_at)}
                                          </div>
                                        </div>
                                      </div>
                                    </td>

                                    {/* 2. Kurir & Resi */}
                                    <td
                                      rowSpan={rowSpanCount}
                                      className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80 space-y-1"
                                    >
                                      <div className="text-[10.5px] font-bold text-slate-800 dark:text-slate-100">
                                        {c.return_courier || c.forward_courier || '-'}
                                      </div>
                                      {c.return_tracking_no ? (
                                        <div className="flex items-center gap-1">
                                          <span className="font-mono text-[10.5px] font-bold text-slate-900 dark:text-white break-all">
                                            {c.return_tracking_no}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              copyText(c.return_tracking_no, 'Resi');
                                            }}
                                            className="p-0.5 text-slate-400 hover:text-indigo-600 shrink-0"
                                          >
                                            <Copy className="w-3 h-3" />
                                          </button>
                                        </div>
                                      ) : (
                                        <span className="text-[10px] text-slate-400">Belum ada resi kembali</span>
                                      )}
                                      {c.forward_tracking_no && c.forward_tracking_no !== c.return_tracking_no && (
                                        <div className="font-mono text-[9.5px] text-slate-400 break-all">
                                          Awal: {c.forward_tracking_no}
                                        </div>
                                      )}
                                    </td>

                                    {/* 3. Status & Alert */}
                                    <td
                                      rowSpan={rowSpanCount}
                                      className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80 space-y-1"
                                    >
                                      <span
                                        className={`inline-block px-2 py-0.5 rounded-md text-[9.5px] font-bold border ${stageMeta.cls}`}
                                      >
                                        {stageMeta.label}
                                      </span>
                                      <div className="text-[10px] text-slate-600 dark:text-slate-300 leading-snug">
                                        {c.marketplace_status || '-'}
                                      </div>
                                      {c.return_shipping_status && (
                                        <div className="text-[9.5px] text-slate-500 leading-snug">
                                          Kurir: {c.return_shipping_status}
                                        </div>
                                      )}
                                      {als
                                        .filter((a) => a.code === 'urgent_appeal_deadline' || a.code === 'refunded_unverified')
                                        .map((a) => (
                                          <div
                                            key={a.code}
                                            className="inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 text-[9px] font-bold mr-1"
                                          >
                                            {a.label}
                                          </div>
                                        ))}
                                      <div className="text-[9.5px] font-semibold">
                                        {c.email_send_count > 0 ? (
                                          <span className="text-emerald-700 dark:text-emerald-400">
                                            ✓ Email terkirim ({c.email_send_count}×)
                                          </span>
                                        ) : (
                                          <span className="text-slate-400">Email belum dikirim</span>
                                        )}
                                      </div>
                                    </td>

                                    {/* 4. Customer */}
                                    <td
                                      rowSpan={rowSpanCount}
                                      className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80 space-y-0.5"
                                    >
                                      <div className="font-semibold text-slate-900 dark:text-white break-words">
                                        {c.recipient_name || c.buyer_username || '-'}
                                      </div>
                                      {c.buyer_username && c.recipient_name !== c.buyer_username && (
                                        <div className="text-[10px] text-slate-400 break-all">
                                          @{c.buyer_username}
                                        </div>
                                      )}
                                      {c.recipient_phone && (
                                        <div className="font-mono text-[10px] text-slate-600 dark:text-slate-300 break-all">
                                          {c.recipient_phone}
                                        </div>
                                      )}
                                    </td>
                                  </>
                                )}

                                {/* 5. SKU */}
                                <td className="py-2 px-2 align-top border-r border-slate-200 dark:border-slate-700/80 font-mono font-bold text-[10.5px] text-slate-800 dark:text-slate-100 break-all">
                                  {it.sku}
                                </td>

                                {/* 6. Nama Produk */}
                                <td className="py-2 px-2 align-top border-r border-slate-200 dark:border-slate-700/80">
                                  <div className="font-medium text-slate-800 dark:text-slate-100 leading-snug">
                                    {it.nama_produk}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                    {it.size && it.size !== '-' && (
                                      <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[9.5px] font-bold">
                                        {it.size}
                                      </span>
                                    )}
                                    {itemIdx === 0 && isPartial && (
                                      <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 text-[9px] font-bold">
                                        {snap?.found_in_wms
                                          ? `Sebagian (${totalRetQty}/${snap.total_qty})`
                                          : 'Sebagian Pesanan'}
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* 7. Qty */}
                                <td className="py-2 px-1.5 align-top text-center border-r border-slate-200 dark:border-slate-700/80 font-mono">
                                  <div className="font-extrabold text-slate-900 dark:text-white">
                                    {qcItem ? `${qcItem.received_qty}/${it.qty_return}` : `×${it.qty_return}`}
                                  </div>
                                  {itemIdx === 0 && snap?.found_in_wms && snap.total_qty > 0 && (
                                    <div className="text-[9px] text-slate-400">
                                      Ord:{snap.total_qty}
                                    </div>
                                  )}
                                </td>

                                {/* 8. Hasil Cek QC */}
                                {itemIdx === 0 && (
                                  <>
                                    <td
                                      rowSpan={rowSpanCount}
                                      className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80 space-y-1"
                                    >
                                      {c.qc_checked_at ? (
                                        <>
                                          <span
                                            className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                                              c.qc_overall_result === 'bermasalah'
                                                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                            }`}
                                          >
                                            {c.qc_overall_result === 'bermasalah'
                                              ? 'Bermasalah'
                                              : 'Sesuai & Baik'}
                                          </span>
                                          <div className="text-[10px] text-slate-600 dark:text-slate-300">
                                            {c.qc_checker_name}
                                          </div>
                                          {c.qc_follow_up && (
                                            <div className="text-[9.5px] font-semibold text-indigo-600 dark:text-indigo-400 leading-snug">
                                              {QC_FOLLOW_UP_LABELS[c.qc_follow_up]}
                                            </div>
                                          )}
                                          {c.qc_photo_urls.length > 0 && (
                                            <div className="text-[9.5px] text-slate-500 flex items-center gap-1">
                                              <Camera className="w-3 h-3" /> {c.qc_photo_urls.length} foto
                                            </div>
                                          )}
                                        </>
                                      ) : (
                                        <span className="text-[10px] text-slate-400">
                                          {c.received_at
                                            ? `Diterima ${c.received_by || ''}`
                                            : 'Belum dicek QC'}
                                        </span>
                                      )}
                                    </td>

                                    {/* 9. Nilai & Alasan */}
                                    <td
                                      rowSpan={rowSpanCount}
                                      className="py-2.5 px-2 align-top border-r border-slate-200 dark:border-slate-700/80 space-y-0.5"
                                    >
                                      <div className="font-mono font-bold text-[10.5px] text-slate-900 dark:text-white">
                                        {formatRp(c.refund_amount)}
                                      </div>
                                      <div
                                        className="text-[9.5px] text-slate-500 dark:text-slate-400 line-clamp-3"
                                        title={c.buyer_return_note || c.return_reason}
                                      >
                                        {c.buyer_return_note || c.return_reason || '-'}
                                      </div>
                                    </td>

                                    {/* 10. Aksi */}
                                    <td rowSpan={rowSpanCount} className="py-2.5 px-2 align-top text-right">
                                      <div className="flex flex-col items-end gap-1 w-full">
                                        {renderPrimaryCta(c, true)}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setActionCase(c);
                                          }}
                                          className="w-full py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1"
                                        >
                                          <MoreHorizontal className="w-3.5 h-3.5" /> Aksi
                                        </button>
                                      </div>
                                    </td>
                                  </>
                                )}
                              </tr>
                            );
                          })}

                          {hasExpandRow && (
                            <tr
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(c.id)) next.delete(c.id);
                                  else next.add(c.id);
                                  return next;
                                });
                              }}
                              className={`${zebraBg} border-t border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-indigo-50/40`}
                            >
                              <td
                                colSpan={3}
                                className="py-1.5 px-2 text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 border-r border-slate-200 dark:border-slate-700/80"
                              >
                                <span className="inline-flex items-center gap-1">
                                  {isExpanded ? (
                                    <>
                                      <ChevronUp className="w-3.5 h-3.5" /> Ringkas produk
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="w-3.5 h-3.5" /> Lihat {c.return_items.length - 3} produk lainnya
                                    </>
                                  )}
                                </span>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Compact List-Table (Zero Horizontal Scroll) */}
            <div className="md:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {filteredCases.map((c) => {
                const stageMeta = STAGE_BADGE_MAP[c.wms_stage] || STAGE_BADGE_MAP.menunggu_paket;
                const firstItem = c.return_items[0];
                const totalQty = c.return_items.reduce((s, it) => s + it.qty_return, 0);
                return (
                  <div
                    key={c.id}
                    onClick={() => setDetailCase(c)}
                    className="p-3 flex items-start justify-between gap-2 active:bg-slate-50 dark:active:bg-slate-800/60"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {c.recipient_name || c.buyer_username || '-'}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${stageMeta.cls}`}>
                          {stageMeta.label}
                        </span>
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-500 truncate">
                        {c.order_no} · {totalQty} pcs · {c.return_tracking_no || c.forward_tracking_no || '-'}
                      </div>
                      {firstItem && (() => {
                        const m = lookupProductBySku(firstItem.sku, undefined, firstItem.nama_produk, firstItem.size);
                        const dispName = m.nama_produk || firstItem.nama_produk;
                        const dispSize = m.size && m.size !== '-' ? m.size : firstItem.size && firstItem.size !== '-' ? firstItem.size : '';
                        return (
                          <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                            {dispName}
                            {dispSize ? ` (${dispSize})` : ''}
                            {c.return_items.length > 1 ? ` (+${c.return_items.length - 1} item)` : ''}
                          </div>
                        );
                      })()}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionCase(c);
                      }}
                      className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* Card View (Single-Elevation App Cards) */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredCases.map((c) => {
              const stageMeta = STAGE_BADGE_MAP[c.wms_stage] || STAGE_BADGE_MAP.menunggu_paket;
              const accent = MARKETPLACE_ACCENT[c.marketplace] || MARKETPLACE_ACCENT.lainnya;
              const als = alertMap.get(c.id) || [];
              const totalQty = c.return_items.reduce((s, it) => s + it.qty_return, 0);

              return (
                <div
                  key={c.id}
                  onClick={() => setDetailCase(c)}
                  className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between cursor-pointer hover:border-indigo-300 transition-colors ${accent.borderLeft}`}
                >
                  <div>
                    <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-bold border ${accent.badgeCls}`}>
                            {RETURN_MARKETPLACE_LABELS[c.marketplace] || c.marketplace}
                          </span>
                          <span className="font-mono font-extrabold text-xs text-slate-900 dark:text-white truncate">
                            {c.order_no}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                          {c.recipient_name || c.buyer_username || '-'}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md text-[9.5px] font-bold border shrink-0 ${stageMeta.cls}`}>
                        {stageMeta.label}
                      </span>
                    </div>

                    <div className="px-3.5 py-2.5 space-y-2 text-[11px]">
                      {als.slice(0, 2).map((a) => (
                        <div
                          key={a.code}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 ${
                            a.severity === 'critical'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate">{a.label}</span>
                        </div>
                      ))}

                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {c.return_items.slice(0, 2).map((it, idx) => {
                          const m = lookupProductBySku(it.sku, undefined, it.nama_produk, it.size);
                          const dispName = m.nama_produk || it.nama_produk;
                          const dispSize = m.size && m.size !== '-' ? m.size : it.size && it.size !== '-' ? it.size : '';
                          return (
                            <div key={`${it.sku}-${idx}`} className="py-1 flex items-center justify-between gap-2">
                              <div className="min-w-0 truncate">
                                <span className="font-mono font-bold">{it.sku}</span>
                                {dispSize ? <span className="ml-1 font-bold text-slate-700 dark:text-slate-200">[{dispSize}]</span> : null} · {dispName}
                              </div>
                              <span className="font-mono font-bold shrink-0">×{it.qty_return}</span>
                            </div>
                          );
                        })}
                        {c.return_items.length > 2 && (
                          <div className="py-1 text-[10px] text-indigo-600 font-semibold">
                            +{c.return_items.length - 2} produk lainnya ({totalQty} pcs total)
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-[10.5px]">
                        <div className="truncate">
                          <span className="text-slate-400 block">Resi Kembali</span>
                          <span className="font-mono font-semibold">
                            {c.return_tracking_no || c.forward_tracking_no || '-'}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 block">Nilai Refund</span>
                          <span className="font-mono font-bold">{formatRp(c.refund_amount)}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                    {renderPrimaryCta(c, false)}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionCase(c);
                      }}
                      className="h-10 sm:h-9 w-10 sm:w-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center shrink-0"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Action Sheet */}
      {actionCase && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="sm:hidden flex justify-center pt-2 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                  {actionCase.order_no}
                </div>
                <div className="text-[11px] text-slate-500">
                  {actionCase.recipient_name || actionCase.buyer_username} ·{' '}
                  {actionCase.return_tracking_no || actionCase.forward_tracking_no || '-'}
                </div>
              </div>
              <button type="button" onClick={() => setActionCase(null)} className="p-1.5 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 space-y-2 text-xs max-h-[70vh] overflow-y-auto pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  const target = actionCase;
                  setActionCase(null);
                  setDetailCase(target);
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
              >
                <div className="font-bold">Lihat Detail & Komparasi Order</div>
                <div className="text-[11px] text-slate-500">Rincian lengkap, foto QC, & riwayat status.</div>
              </button>
              {actionCase.physical_receipt_status !== 'diterima_fisik' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleMarkReceived([actionCase], false)}
                    className="w-full text-left p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30 min-h-[48px]"
                  >
                    <div className="font-bold text-emerald-700 dark:text-emerald-300">Tandai Paket Diterima di Gudang</div>
                    <div className="text-[11px] text-emerald-600/90">Konfirmasi fisik paket telah tiba di gudang.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkDispute(actionCase, 'Status kurir terkirim ke penjual namun paket fisik belum diterima gudang.')}
                    className="w-full text-left p-3 rounded-xl border border-rose-200 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30 min-h-[48px]"
                  >
                    <div className="font-bold text-rose-700 dark:text-rose-300">Tandai Sengketa Belum Terima</div>
                    <div className="text-[11px] text-rose-600/90">Jika kurir menyatakan terkirim padahal paket belum ada.</div>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = actionCase;
                  setActionCase(null);
                  setQcModalCase(target);
                }}
                className="w-full text-left p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40 min-h-[48px]"
              >
                <div className="font-bold text-indigo-700 dark:text-indigo-300">Unboxing & Cek QC Paket</div>
                <div className="text-[11px] text-indigo-600/90">Catat qty diterima, kesesuaian produk, kondisi, & foto bukti.</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = actionCase;
                  setActionCase(null);
                  setEmailModalCases([target]);
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[48px]"
              >
                <div className="font-bold">Kirim Email Laporan</div>
                <div className="text-[11px] text-slate-500">Kirim data penerimaan & hasil QC ke email tim.</div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {pendingPreview && (
        <OnlineReturnImportPreviewModal
          preview={pendingPreview}
          saving={savingImport}
          onClose={() => !savingImport && setPendingPreview(null)}
          onConfirm={handleConfirmImport}
        />
      )}

      {qcModalCase && (
        <OnlineReturnQcModal
          returnCase={qcModalCase}
          productCatalog={productCatalog}
          actorName={actorName}
          saving={busyAction}
          onClose={() => !busyAction && setQcModalCase(null)}
          onSave={(qcInput, openEmail) => handleSaveQc(qcModalCase, qcInput, openEmail)}
          onRefreshComparison={() => handleRefreshComparison(qcModalCase)}
          onShowToast={(msg, t) => onNotify(msg, t)}
        />
      )}

      {detailCase && (
        <OnlineReturnDetailModal
          returnCase={detailCase}
          busy={busyAction}
          onClose={() => setDetailCase(null)}
          onMarkReceived={() => handleMarkReceived([detailCase], false)}
          onMarkDispute={(note) => handleMarkDispute(detailCase, note)}
          onOpenQc={() => {
            const target = detailCase;
            setDetailCase(null);
            setQcModalCase(target);
          }}
          onOpenEmail={() => {
            setEmailModalCases([detailCase]);
          }}
          onRefreshComparison={() => handleRefreshComparison(detailCase)}
          onDelete={() => handleDeleteCase(detailCase)}
          onCopy={copyText}
        />
      )}

      {emailModalCases && emailModalCases.length > 0 && (
        <OnlineReturnEmailModal
          cases={emailModalCases}
          actorName={actorName}
          sending={sendingEmail}
          onClose={() => !sendingEmail && setEmailModalCases(null)}
          onSend={handleSendEmail}
        />
      )}

      {showQuickScanModal && (
        <OnlineReturnQuickScanModal
          defaultCaseType={mode}
          allCases={allCases}
          productCatalog={productCatalog}
          busy={busyAction}
          onClose={() => !busyAction && setShowQuickScanModal(false)}
          onReceiveExisting={async (c, openQc) => {
            await handleMarkReceived([c], openQc);
            setShowQuickScanModal(false);
          }}
          onCreateManual={async (input, openQc) => {
            setBusyAction(true);
            try {
              const res = await createManualReturnCase(input, allCases, actorName);
              setAllCases(res.updatedCases);
              setShowQuickScanModal(false);
              playSuccessBeep();
              onNotify(`Kasus ${res.createdCase.order_no} berhasil dicatat`, 'success');
              if (openQc) setQcModalCase(res.createdCase);
            } catch (err: any) {
              onNotify(err?.message || 'Gagal mencatat kasus manual', 'error');
            } finally {
              setBusyAction(false);
            }
          }}
        />
      )}

      {showHistoryModal && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Riwayat Impor Data ({importJobs.length})</h3>
              <button type="button" onClick={() => setShowHistoryModal(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {importJobs.length === 0 ? (
                <div className="py-8 text-center text-slate-400">Belum ada riwayat impor.</div>
              ) : (
                importJobs.map((j) => (
                  <div key={j.id} className="py-2.5 space-y-0.5">
                    <div className="font-bold text-slate-900 dark:text-white">{j.file_name}</div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(j.created_at).toLocaleString('id-ID')} · {j.imported_by} · {j.detected_types}
                    </div>
                    <div className="text-[11px] text-indigo-600 dark:text-indigo-400">
                      Baru Refund: {j.summary?.newRefunds || 0} · Gagal Kirim: {j.summary?.newFailedDeliveries || 0} · Alert Belum Terima: {j.summary?.newlyDeliveredAlerts || 0}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showSettingsModal && (
        <OnlineReturnSettingsModal
          storageMode={storageMode}
          actorName={actorName}
          onClose={() => setShowSettingsModal(false)}
          onShowToast={(msg, t) => onNotify(msg, t)}
        />
      )}
    </div>
  );
};
