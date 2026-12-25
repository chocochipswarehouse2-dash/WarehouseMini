import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShoppingBag,
  Store,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../../types';
import {
  BuyingStaffEmailConfig,
  BuyingStaffItem,
  BuyingStaffRecord,
  BuyingStaffStatus,
  DEFAULT_BUYING_STAFF_EMAIL_CONFIG,
  buyingStaffRequiresSjToWh,
  deleteBuyingStaffRequest,
  dispatchBuyingStaffEmail,
  doesRecordBelongToStoreSession,
  fetchBuyingStaffEmailConfig,
  fetchBuyingStaffRequests,
  generateStoreServiceTicketNo,
  isStoreFulfillmentSource,
  notifyStoreServiceEvent,
  parseEmailListInput,
  saveBuyingStaffEmailConfig,
  saveBuyingStaffRequest,
} from '../../../services/storeServicesHubService';
import { DEFAULT_OUTLETS, getFullStoreName } from '../../../services/gasManualShipment';
import { getStoreCode } from '../../../utils/transactionGenerator';
import { extractSizeFromSku, rankProductPartialMatches } from '../../../utils/sortUtils';
import { formatRetailProductName, sanitizeLabelVariant } from '../../../utils/csvToolsUtils';
import { getUserPersonName } from '../../../utils/userResolver';

interface StoreBuyingStaffSectionProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  isStoreUser: boolean;
  userAssignedStore: string;
  userIsAdmin: boolean;
  focusedQuery?: string;
  focusToken?: number;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const WAREHOUSE_FULFILLMENT_LABEL = 'Gudang Pusat (Warehouse)';

const STATUS_META: Record<BuyingStaffStatus, { label: string; toneClass: string }> = {
  submitted: {
    label: 'Diajukan',
    toneClass:
      'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
  },
  emailed: {
    label: 'Terkirim ke HRD · Finance · MD',
    toneClass:
      'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  approved: {
    label: 'Disetujui & Diproses',
    toneClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  completed: {
    label: 'Selesai',
    toneClass:
      'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
  },
  rejected: {
    label: 'Ditolak',
    toneClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

function resolvePriceNum(p: ProductItem): number {
  const direct = Number(p.price) || 0;
  if (direct > 0) return direct;
  const ch = (p as any).dealpos_channels;
  if (ch && typeof ch === 'object') {
    const tp = Number(ch.TP || ch.tp || 0);
    if (tp > 0) return tp;
  }
  return 0;
}

export const StoreBuyingStaffSection: React.FC<StoreBuyingStaffSectionProps> = ({
  session,
  productCatalog,
  isStoreUser,
  userAssignedStore,
  userIsAdmin,
  focusedQuery,
  focusToken,
  onShowToast,
}) => {
  const isWarehouseSide = !isStoreUser || userIsAdmin;
  const [records, setRecords] = useState<BuyingStaffRecord[]>([]);
  const [emailConfig, setEmailConfig] = useState<BuyingStaffEmailConfig>(DEFAULT_BUYING_STAFF_EMAIL_CONFIG);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEmailSetupModal, setShowEmailSetupModal] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | BuyingStaffStatus>('all');
  const [searchList, setSearchList] = useState('');
  const deferredSearchList = useDeferredValue(searchList);

  // Create Form State
  const [selectedStore, setSelectedStore] = useState(
    userAssignedStore || getFullStoreName(session?.store_name || session?.store_code || '') || DEFAULT_OUTLETS[0]?.nama || ''
  );
  const [picPengaju, setPicPengaju] = useState(
    session?.name || getUserPersonName(session?.username || '') || ''
  );
  const [namaKaryawan, setNamaKaryawan] = useState('');
  const [nikKaryawan, setNikKaryawan] = useState('');
  const [divisiKaryawan, setDivisiKaryawan] = useState('');
  const [noTelpKaryawan, setNoTelpKaryawan] = useState('');
  const [metodeBayar, setMetodeBayar] = useState('Potong Gaji');
  const [noSjToWh, setNoSjToWh] = useState('');
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<BuyingStaffItem[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const deferredCatalogSearch = useDeferredValue(catalogSearch);
  const [defaultFulfillment, setDefaultFulfillment] = useState(WAREHOUSE_FULFILLMENT_LABEL);

  // Email Setup Form State (Warehouse only)
  const [hrdInput, setHrdInput] = useState('');
  const [financeInput, setFinanceInput] = useState('');
  const [mdInput, setMdInput] = useState('');
  const [whCcInput, setWhCcInput] = useState('');
  const [autoSendEmail, setAutoSendEmail] = useState(true);
  const [subjectPrefix, setSubjectPrefix] = useState('[Buying Staff]');

  const fulfillmentOptions = useMemo(
    () => [WAREHOUSE_FULFILLMENT_LABEL, ...DEFAULT_OUTLETS.map((o) => o.nama)],
    []
  );

  const loadData = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [res, cfg] = await Promise.all([
        fetchBuyingStaffRequests(force),
        fetchBuyingStaffEmailConfig(force),
      ]);
      setRecords(res.items);
      setEmailConfig(cfg);
    } catch {
      onShowToast('Gagal memuat data Buying Staff.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (userAssignedStore) setSelectedStore(userAssignedStore);
  }, [userAssignedStore]);

  useEffect(() => {
    if (focusedQuery && focusedQuery.trim()) {
      setStatusFilter('all');
      setSearchList(focusedQuery.trim());
    }
  }, [focusedQuery, focusToken]);

  const openEmailSetup = () => {
    setHrdInput((emailConfig.hrd_emails || []).join(', '));
    setFinanceInput((emailConfig.finance_emails || []).join(', '));
    setMdInput((emailConfig.md_emails || []).join(', '));
    setWhCcInput((emailConfig.warehouse_cc_emails || []).join(', '));
    setAutoSendEmail(Boolean(emailConfig.auto_send_on_submit));
    setSubjectPrefix(emailConfig.subject_prefix || '[Buying Staff]');
    setShowEmailSetupModal(true);
  };

  const handleSaveEmailConfig = async () => {
    setSaving(true);
    try {
      const nextCfg = await saveBuyingStaffEmailConfig(
        {
          hrd_emails: parseEmailListInput(hrdInput),
          finance_emails: parseEmailListInput(financeInput),
          md_emails: parseEmailListInput(mdInput),
          warehouse_cc_emails: parseEmailListInput(whCcInput),
          auto_send_on_submit: autoSendEmail,
          subject_prefix: subjectPrefix.trim() || '[Buying Staff]',
        },
        session?.username || 'warehouse'
      );
      setEmailConfig(nextCfg);
      setShowEmailSetupModal(false);
      onShowToast('Pengaturan email tujuan HRD, Finance & MD tersimpan.', 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan pengaturan email.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const catalogMatches = useMemo(() => {
    const q = deferredCatalogSearch.trim();
    if (!q || !showCreateModal) return [];
    const pool = productCatalog
      .map((p) => {
        const sku = String((p as any).sku || p.k || '').trim();
        if (!sku) return null;
        return {
          sku,
          name: formatRetailProductName(String(p.p || p.n || sku)),
          size: sanitizeLabelVariant(String(p.s || extractSizeFromSku(sku) || '')) || '-',
          category: String(p.category || p.c || '').trim(),
          price: resolvePriceNum(p),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return rankProductPartialMatches(
      q,
      pool,
      (x) => ({ sku: x.sku, name: x.name, size: x.size, category: x.category }),
      30
    );
  }, [deferredCatalogSearch, productCatalog, showCreateModal]);

  const needsSjToWh = useMemo(() => buyingStaffRequiresSjToWh(draftItems), [draftItems]);

  const handleAddDraftItem = (p: { sku: string; name: string; size: string; price: number }) => {
    setDraftItems((prev) => {
      const idx = prev.findIndex(
        (it) => it.sku.toUpperCase() === p.sku.toUpperCase() && it.fulfillment === defaultFulfillment
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sku: p.sku,
          nama_produk: p.name,
          size: p.size,
          qty: 1,
          price: p.price || 0,
          fulfillment: defaultFulfillment,
        },
        ...prev,
      ];
    });
  };

  const handleSubmitBuyingStaff = async () => {
    const storeName = (isStoreUser && userAssignedStore ? userAssignedStore : selectedStore).trim();
    if (!namaKaryawan.trim()) {
      onShowToast('Isi nama karyawan pembeli terlebih dahulu.', 'warning');
      return;
    }
    if (!picPengaju.trim()) {
      onShowToast('Isi nama PIC pengaju terlebih dahulu.', 'warning');
      return;
    }
    if (draftItems.length === 0) {
      onShowToast('Tambahkan minimal 1 produk pembelian karyawan.', 'warning');
      return;
    }
    if (needsSjToWh && !noSjToWh.trim()) {
      onShowToast(
        'Karena terdapat produk dengan fulfilment dari Store, wajib mengisi No. Surat Jalan to WH.',
        'warning'
      );
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const totalQty = draftItems.reduce((s, it) => s + (Number(it.qty) || 1), 0);
      const totalNominal = draftItems.reduce(
        (s, it) => s + (Number(it.qty) || 1) * (Number(it.price) || 0),
        0
      );

      let rec: BuyingStaffRecord = {
        id: `buy_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        request_no: generateStoreServiceTicketNo('BUY'),
        store_name: getFullStoreName(storeName) || storeName || 'Store',
        store_code: getStoreCode(storeName) || '',
        pic_pengaju: picPengaju.trim(),
        nama_karyawan: namaKaryawan.trim(),
        nik_karyawan: nikKaryawan.trim(),
        divisi_karyawan: divisiKaryawan.trim(),
        no_telp_karyawan: noTelpKaryawan.trim(),
        metode_bayar: metodeBayar,
        no_sj_to_wh: noSjToWh.trim(),
        items: draftItems,
        total_qty: totalQty,
        total_nominal: totalNominal,
        status: 'submitted',
        notes: notes.trim(),
        email_status: 'pending',
        email_recipients: [],
        created_by_username: session?.username || '',
        created_at: nowIso,
        updated_at: nowIso,
      };

      // 1. Simpan record ke database TERLEBIH DAHULU agar tidak pernah hilang walau email/GAS gagal
      const configuredCount =
        (emailConfig.hrd_emails?.length || 0) +
        (emailConfig.finance_emails?.length || 0) +
        (emailConfig.md_emails?.length || 0);

      const shouldAutoEmail = Boolean(emailConfig.auto_send_on_submit && configuredCount > 0);
      if (!shouldAutoEmail) {
        rec = {
          ...rec,
          email_status: 'skipped',
          email_error:
            configuredCount === 0
              ? 'Email HRD/Finance/MD belum diatur di Setup Email Warehouse.'
              : 'Kirim otomatis dinonaktifkan.',
        };
      }

      await saveBuyingStaffRequest(rec);
      setRecords((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);

      // 2. Baru kirim email otomatis bila aktif & alamat sudah diatur (non-blocking terhadap penyimpanan)
      if (shouldAutoEmail) {
        try {
          const mailRes = await dispatchBuyingStaffEmail(rec, emailConfig);
          rec = {
            ...rec,
            status: mailRes.success ? 'emailed' : 'submitted',
            email_status: mailRes.success ? 'sent' : 'failed',
            email_recipients: mailRes.recipients,
            email_sent_at: mailRes.success ? new Date().toISOString() : undefined,
            email_error: mailRes.success ? undefined : mailRes.message,
            updated_at: new Date().toISOString(),
          };
          await saveBuyingStaffRequest(rec);
          setRecords((prev) => prev.map((x) => (x.id === rec.id ? rec : x)));
        } catch (mailErr: any) {
          rec = {
            ...rec,
            email_status: 'failed',
            email_error: mailErr?.message || 'Gagal mengirim email otomatis.',
            updated_at: new Date().toISOString(),
          };
          try {
            await saveBuyingStaffRequest(rec);
            setRecords((prev) => prev.map((x) => (x.id === rec.id ? rec : x)));
          } catch {
            // Record already saved on step 1
          }
        }
      }

      notifyStoreServiceEvent({
        title: `Buying Staff ${rec.request_no} — ${rec.nama_karyawan}`,
        body: `${rec.total_qty} pcs dari ${rec.store_name}${rec.no_sj_to_wh ? ` · SJ to WH: ${rec.no_sj_to_wh}` : ''}`,
        tag: `store-buying-${rec.id}`,
      });

      if (rec.email_status === 'sent') {
        onShowToast(
          `Pengajuan ${rec.request_no} tersimpan & email terkirim ke ${rec.email_recipients.length} penerima (HRD/Finance/MD).`,
          'success'
        );
      } else {
        onShowToast(
          `Pengajuan ${rec.request_no} tersimpan. ${rec.email_error || ''}`.trim(),
          'info'
        );
      }

      setNamaKaryawan('');
      setNikKaryawan('');
      setDivisiKaryawan('');
      setNoTelpKaryawan('');
      setNoSjToWh('');
      setNotes('');
      setDraftItems([]);
      setCatalogSearch('');
      setShowCreateModal(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan pengajuan Buying Staff.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResendEmail = async (rec: BuyingStaffRecord) => {
    if (sendingEmailId) return;
    setSendingEmailId(rec.id);
    try {
      const mailRes = await dispatchBuyingStaffEmail(rec, emailConfig);
      const updated: BuyingStaffRecord = {
        ...rec,
        status: mailRes.success && rec.status === 'submitted' ? 'emailed' : rec.status,
        email_status: mailRes.success ? 'sent' : 'failed',
        email_recipients: mailRes.recipients,
        email_sent_at: mailRes.success ? new Date().toISOString() : rec.email_sent_at,
        email_error: mailRes.success ? undefined : mailRes.message,
        updated_at: new Date().toISOString(),
      };
      await saveBuyingStaffRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      onShowToast(
        mailRes.success
          ? `Email Buying Staff ${rec.request_no} berhasil dikirim ke HRD/Finance/MD.`
          : mailRes.message,
        mailRes.success ? 'success' : 'warning'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim email Buying Staff.', 'error');
    } finally {
      setSendingEmailId(null);
    }
  };

  const handleUpdateStatus = async (rec: BuyingStaffRecord, nextStatus: BuyingStaffStatus) => {
    try {
      const actor = session?.name || getUserPersonName(session?.username || '') || session?.username || 'Warehouse';
      const updated: BuyingStaffRecord = {
        ...rec,
        status: nextStatus,
        processed_by: actor,
        processed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await saveBuyingStaffRequest(updated);
      setRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      onShowToast(`Status ${rec.request_no} diubah menjadi ${STATUS_META[nextStatus].label}.`, 'success');
    } catch {
      onShowToast('Gagal memperbarui status pengajuan.', 'error');
    }
  };

  const handleDelete = async (rec: BuyingStaffRecord) => {
    try {
      await deleteBuyingStaffRequest(rec.id);
      setRecords((prev) => prev.filter((x) => x.id !== rec.id));
      setConfirmDeleteId(null);
      onShowToast(`Pengajuan ${rec.request_no} dihapus.`, 'info');
    } catch {
      onShowToast('Gagal menghapus pengajuan.', 'error');
    }
  };

  const scopedRecords = useMemo(() => {
    return records.filter((r) => {
      if (isStoreUser && !userIsAdmin) {
        if (!doesRecordBelongToStoreSession(r, session, userAssignedStore)) return false;
      }
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (deferredSearchList.trim()) {
        const q = deferredSearchList.trim().toLowerCase();
        const hay = [
          r.request_no,
          r.nama_karyawan,
          r.nik_karyawan,
          r.store_name,
          r.pic_pengaju,
          r.no_sj_to_wh,
          ...(r.items || []).map((i) => `${i.sku} ${i.nama_produk} ${i.fulfillment}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, isStoreUser, userIsAdmin, session, userAssignedStore, statusFilter, deferredSearchList]);

  const totalConfiguredEmails =
    (emailConfig.hrd_emails?.length || 0) +
    (emailConfig.finance_emails?.length || 0) +
    (emailConfig.md_emails?.length || 0);

  return (
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="min-w-[220px] flex-1">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Buying Staff (Pembelian Karyawan)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {scopedRecords.length} pengajuan · Penerima email aktif: HRD ({emailConfig.hrd_emails.length}), Finance ({emailConfig.finance_emails.length}), MD ({emailConfig.md_emails.length})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {isWarehouseSide && (
              <button
                type="button"
                onClick={openEmailSetup}
                className="h-9 px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5 text-indigo-500" />
                <span>Setup Email HRD · Finance · MD</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={loading}
              className="h-9 px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="h-9 px-3.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ajukan Buying Staff</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchList}
              onChange={(e) => setSearchList(e.target.value)}
              placeholder="Cari no. tiket, nama karyawan, No. SJ to WH, atau SKU..."
              className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-900 dark:text-white"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="all">Semua Status</option>
            <option value="submitted">Diajukan</option>
            <option value="emailed">Terkirim ke HRD/Finance/MD</option>
            <option value="approved">Disetujui & Diproses</option>
            <option value="completed">Selesai</option>
            <option value="rejected">Ditolak</option>
          </select>
        </div>
      </div>

      {isWarehouseSide && totalConfiguredEmails === 0 && (
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            Daftar email penerima <strong>HRD, Finance, dan MD</strong> belum diisi. Atur sekarang agar pengajuan Buying Staff otomatis terkirim via email.
          </span>
          <button
            type="button"
            onClick={openEmailSetup}
            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 cursor-pointer"
          >
            Atur Email
          </button>
        </div>
      )}

      {/* List */}
      {loading && scopedRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
          Memuat pengajuan Buying Staff...
        </div>
      ) : scopedRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <ShoppingBag className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Belum ada pengajuan Buying Staff
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Karyawan dapat mengajukan pembelian produk beserta sumber fulfilment. Jika fulfilment berasal dari Store, PIC pengaju wajib melampirkan No. Surat Jalan to WH.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {scopedRecords.map((rec) => {
            const st = STATUS_META[rec.status] || STATUS_META.submitted;
            const createdStr = rec.created_at
              ? new Date(rec.created_at).toLocaleString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '-';
            return (
              <div
                key={rec.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-[240px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                        {rec.request_no}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${st.toneClass}`}>
                        {st.label}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {rec.metode_bayar}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                      {rec.nama_karyawan}
                      {rec.nik_karyawan ? <span className="font-mono font-normal text-slate-500"> · NIK {rec.nik_karyawan}</span> : ''}
                      {rec.divisi_karyawan ? <span className="font-normal text-slate-500"> · {rec.divisi_karyawan}</span> : ''}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 tabular-nums">
                      <span>Store: {rec.store_name}</span>
                      <span>· PIC: {rec.pic_pengaju || '-'}</span>
                      <span>· {createdStr}</span>
                      <span>· {rec.total_qty} pcs</span>
                      {rec.total_nominal > 0 && (
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          · Rp {Math.round(rec.total_nominal).toLocaleString('id-ID')}
                        </span>
                      )}
                    </div>
                    {rec.no_sj_to_wh && (
                      <div className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold">
                        No. Surat Jalan to WH: <span className="font-mono font-bold">{rec.no_sj_to_wh}</span>
                      </div>
                    )}
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Status Email:{' '}
                      <span
                        className={
                          rec.email_status === 'sent'
                            ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                            : rec.email_status === 'failed'
                            ? 'font-semibold text-rose-600 dark:text-rose-400'
                            : 'font-semibold text-amber-700 dark:text-amber-400'
                        }
                      >
                        {rec.email_status === 'sent'
                          ? `Terkirim (${rec.email_recipients.length} penerima)`
                          : rec.email_status === 'failed'
                          ? `Gagal (${rec.email_error || 'periksa GAS'})`
                          : rec.email_error || 'Belum dikirim'}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isWarehouseSide && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleResendEmail(rec)}
                          disabled={sendingEmailId === rec.id}
                          className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          {sendingEmailId === rec.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5 text-indigo-500" />
                          )}
                          <span>{rec.email_status === 'sent' ? 'Kirim Ulang Email' : 'Kirim Email Tim'}</span>
                        </button>
                        {rec.status !== 'approved' && rec.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateStatus(rec, 'approved')}
                            className="h-8 px-2.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Setujui</span>
                          </button>
                        )}
                        {rec.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateStatus(rec, 'completed')}
                            className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Selesai</span>
                          </button>
                        )}
                        {rec.status !== 'rejected' && rec.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateStatus(rec, 'rejected')}
                            className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Tolak</span>
                          </button>
                        )}
                      </>
                    )}
                    {(userIsAdmin || rec.status === 'submitted') && (
                      confirmDeleteId === rec.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(rec)}
                            className="h-8 px-2.5 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer whitespace-nowrap"
                          >
                            Hapus?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rec.id)}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                          title="Hapus pengajuan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Items: Native Mobile List (< md) + Desktop Table (>= md) */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {(rec.items || []).map((it) => (
                      <div key={it.id || it.sku} className="py-2 flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {it.nama_produk}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {it.sku} · Size {it.size || '-'}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                            Sumber: <span className="font-semibold">{it.fulfillment}</span>
                            {isStoreFulfillmentSource(it.fulfillment) && (
                              <span className="ml-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                (Store)
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {it.qty} pcs
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[10px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                          <th className="py-1.5 pr-3">SKU</th>
                          <th className="py-1.5 pr-3">Nama Produk</th>
                          <th className="py-1.5 pr-3 text-center">Size</th>
                          <th className="py-1.5 pr-3">Sumber Fulfilment</th>
                          <th className="py-1.5 text-right">Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {(rec.items || []).map((it) => (
                          <tr key={it.id || it.sku}>
                            <td className="py-1.5 pr-3 font-mono font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                              {it.sku}
                            </td>
                            <td className="py-1.5 pr-3 font-medium text-slate-800 dark:text-slate-100">
                              {it.nama_produk}
                            </td>
                            <td className="py-1.5 pr-3 text-center text-slate-600 dark:text-slate-300">
                              {it.size || '-'}
                            </td>
                            <td className="py-1.5 pr-3 text-slate-700 dark:text-slate-200 font-medium">
                              {it.fulfillment}
                              {isStoreFulfillmentSource(it.fulfillment) && (
                                <span className="ml-1.5 text-[10px] text-amber-700 dark:text-amber-400 font-semibold">
                                  (Store)
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                              {it.qty} pcs
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Buying Staff Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Form Pengajuan Buying Staff
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pengajuan akan otomatis dikirim via email ke tim HRD, Finance, dan MD yang terkonfigurasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    Nama Karyawan Pembeli *
                  </label>
                  <input
                    type="text"
                    value={namaKaryawan}
                    onChange={(e) => setNamaKaryawan(e.target.value)}
                    placeholder="Nama lengkap karyawan"
                    className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    NIK / ID Karyawan
                  </label>
                  <input
                    type="text"
                    value={nikKaryawan}
                    onChange={(e) => setNikKaryawan(e.target.value)}
                    placeholder="Opsional"
                    className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    Divisi / Jabatan
                  </label>
                  <input
                    type="text"
                    value={divisiKaryawan}
                    onChange={(e) => setDivisiKaryawan(e.target.value)}
                    placeholder="Mis. SPG / Store Leader / Staff"
                    className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    Store Pengaju
                  </label>
                  {isStoreUser && userAssignedStore ? (
                    <div className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                      <Store className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">{userAssignedStore}</span>
                    </div>
                  ) : (
                    <select
                      value={selectedStore}
                      onChange={(e) => setSelectedStore(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {DEFAULT_OUTLETS.map((o) => (
                        <option key={o.nama} value={o.nama}>
                          {o.nama}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    PIC Pengaju *
                  </label>
                  <input
                    type="text"
                    value={picPengaju}
                    onChange={(e) => setPicPengaju(e.target.value)}
                    placeholder="Nama PIC Store"
                    className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                    Metode Pembayaran
                  </label>
                  <select
                    value={metodeBayar}
                    onChange={(e) => setMetodeBayar(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Potong Gaji">Potong Gaji</option>
                    <option value="Transfer">Transfer</option>
                    <option value="Tunai / Kasir Store">Tunai / Kasir Store</option>
                  </select>
                </div>
              </div>

              {/* Add Product & Fulfilment */}
              <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-end">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                      Cari Produk (Master Produk)
                    </label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder="Ketik SKU atau nama produk..."
                        className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 h-5 mb-1">
                      Default Fulfilment Item Baru
                    </label>
                    <select
                      value={defaultFulfillment}
                      onChange={(e) => setDefaultFulfillment(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {fulfillmentOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {catalogMatches.length > 0 && (
                  <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {catalogMatches.map((m) => (
                      <button
                        key={m.sku}
                        type="button"
                        onClick={() => handleAddDraftItem(m)}
                        className="w-full px-3 py-2 text-left hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{m.name}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {m.sku} · Size {m.size}
                            {m.price > 0 ? ` · Rp ${Math.round(m.price).toLocaleString('id-ID')}` : ''}
                          </div>
                        </div>
                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 shrink-0 inline-flex items-center gap-1">
                          <Plus className="w-3.5 h-3.5" /> Tambah
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Selected Items */}
                {draftItems.length > 0 && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {draftItems.map((it) => (
                      <div key={it.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-[180px] flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white">{it.nama_produk}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {it.sku} · Size {it.size}
                          </div>
                        </div>
                        <select
                          value={it.fulfillment}
                          onChange={(e) =>
                            setDraftItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, fulfillment: e.target.value } : x))
                            )
                          }
                          className="h-8 px-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                        >
                          {fulfillmentOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, qty: Math.max(1, x.qty - 1) } : x))
                              )
                            }
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center font-mono text-xs font-bold">{it.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, qty: x.qty + 1 } : x))
                              )
                            }
                            className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraftItems((prev) => prev.filter((x) => x.id !== it.id))}
                            className="w-7 h-7 rounded-md text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Mandatory No. SJ to WH if Fulfilment from Store */}
              {needsSjToWh && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Fulfilment dari Store Terdeteksi — Wajib Isi No. Surat Jalan to WH</span>
                  </div>
                  <input
                    type="text"
                    value={noSjToWh}
                    onChange={(e) => setNoSjToWh(e.target.value)}
                    placeholder="Masukkan No. Surat Jalan to WH (contoh: TO.2612/CPJ/0012)"
                    className="w-full h-9 px-3 text-xs font-mono font-bold rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Keterangan pembelian / cicilan / catatan khusus untuk HRD, Finance & MD"
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="h-9 px-3.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitBuyingStaff()}
                disabled={saving}
                className="h-9 px-4 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Ajukan &amp; Kirim Email</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email Setup Modal (Warehouse Only) */}
      {showEmailSetupModal && isWarehouseSide && (
        <div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Setup Email Tim Buying Staff
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pisahkan dengan koma atau baris baru jika lebih dari 1 alamat email.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEmailSetupModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Email Tim HRD
                </label>
                <input
                  type="text"
                  value={hrdInput}
                  onChange={(e) => setHrdInput(e.target.value)}
                  placeholder="hrd@chocochips.co.id"
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Email Tim Finance
                </label>
                <input
                  type="text"
                  value={financeInput}
                  onChange={(e) => setFinanceInput(e.target.value)}
                  placeholder="finance@chocochips.co.id"
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Email Tim MD (Merchandising)
                </label>
                <input
                  type="text"
                  value={mdInput}
                  onChange={(e) => setMdInput(e.target.value)}
                  placeholder="md@chocochips.co.id"
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  CC Warehouse (Opsional)
                </label>
                <input
                  type="text"
                  value={whCcInput}
                  onChange={(e) => setWhCcInput(e.target.value)}
                  placeholder="chocochips.warehouse2@gmail.com"
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Prefix Subjek Email
                </label>
                <input
                  type="text"
                  value={subjectPrefix}
                  onChange={(e) => setSubjectPrefix(e.target.value)}
                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={autoSendEmail}
                  onChange={(e) => setAutoSendEmail(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Kirim email otomatis setiap kali pengajuan Buying Staff disubmit</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEmailSetupModal(false)}
                className="h-9 px-3 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEmailConfig()}
                disabled={saving}
                className="h-9 px-4 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Simpan Konfigurasi</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
