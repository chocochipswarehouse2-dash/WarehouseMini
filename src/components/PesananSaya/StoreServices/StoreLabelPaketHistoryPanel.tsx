import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  Edit2,
  Eye,
  Filter,
  History,
  LayoutGrid,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Table,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { UserSession } from '../../../types';
import type { StoreLabelPaketRecord } from '../../../services/storeServicesHubService';
import { ResponsiveSelect, ResponsiveSelectOption } from '../../common/ResponsiveSelect';
import { ResponsiveMenuPopover } from '../../common/ResponsiveMenuPopover';
import { QrCodeImage } from '../../CetakLabel/LabelPaketPrintArea';

type ViewMode = 'table' | 'card';
type DateRangeFilter = 'all' | 'today' | '7d' | '30d';
type PrintStatusFilter = 'all' | 'printed' | 'unprinted';

interface StoreLabelPaketHistoryPanelProps {
  records: StoreLabelPaketRecord[];
  loading: boolean;
  printingBusy: boolean;
  pendingOutboxIds?: Set<string>;
  session: UserSession | null;
  isStoreUser: boolean;
  userIsAdmin: boolean;
  adminViewAllStores: boolean;
  onToggleAdminScope: (allStores: boolean) => void;
  onRefresh: (force: boolean) => void;
  onCreateNew: () => void;
  onReprintLabels: (items: StoreLabelPaketRecord[]) => Promise<void>;
  onEditRecord: (record: StoreLabelPaketRecord) => void;
  onDuplicateToForm: (record: StoreLabelPaketRecord) => void;
  onSaveRecipientToAutoFill: (record: StoreLabelPaketRecord) => Promise<void>;
  onDeleteRecord: (record: StoreLabelPaketRecord) => Promise<void>;
}

function getLocalDateKey(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateTimeShort(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  try {
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export const StoreLabelPaketHistoryPanel: React.FC<StoreLabelPaketHistoryPanelProps> = ({
  records,
  loading,
  printingBusy,
  pendingOutboxIds,
  session,
  isStoreUser,
  userIsAdmin,
  adminViewAllStores,
  onToggleAdminScope,
  onRefresh,
  onCreateNew,
  onReprintLabels,
  onEditRecord,
  onDuplicateToForm,
  onSaveRecipientToAutoFill,
  onDeleteRecord,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [printStatus, setPrintStatus] = useState<PrintStatusFilter>('all');
  const [picFilter, setPicFilter] = useState('ALL');
  const [courierFilter, setCourierFilter] = useState('ALL');
  const [storeFilter, setStoreFilter] = useState('ALL');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [detailRecord, setDetailRecord] = useState<StoreLabelPaketRecord | null>(null);
  const [actionRecord, setActionRecord] = useState<StoreLabelPaketRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoreLabelPaketRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [utilMenuOpen, setUtilMenuOpen] = useState(false);
  const utilBtnRef = useRef<HTMLButtonElement>(null);

  const todayKey = useMemo(() => getLocalDateKey(new Date().toISOString()), []);

  const kpiCounts = useMemo(() => {
    let today = 0;
    let printed = 0;
    let unprinted = 0;
    for (const r of records) {
      if (getLocalDateKey(r.created_at) === todayKey) today++;
      if ((Number(r.print_count) || 0) > 0) printed++;
      else unprinted++;
    }
    return { total: records.length, today, printed, unprinted };
  }, [records, todayKey]);

  const picOptions = useMemo<ResponsiveSelectOption[]>(() => {
    const map = new Map<string, number>();
    for (const r of records) {
      const pic = String(r.pic_store || '').trim();
      if (!pic) continue;
      map.set(pic, (map.get(pic) || 0) + 1);
    }
    const sorted = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return [
      { value: 'ALL', label: 'Semua PIC Store' },
      ...sorted.map(([name, cnt]) => ({
        value: name,
        label: name,
        description: `${cnt} label`,
      })),
    ];
  }, [records]);

  const courierOptions = useMemo<ResponsiveSelectOption[]>(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.ekspedisi) set.add(r.ekspedisi);
    }
    return [
      { value: 'ALL', label: 'Semua Ekspedisi' },
      ...Array.from(set)
        .sort()
        .map((c) => ({ value: c, label: c })),
    ];
  }, [records]);

  const storeOptions = useMemo<ResponsiveSelectOption[]>(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.store_name) set.add(r.store_name);
    }
    return [
      { value: 'ALL', label: 'Semua Store' },
      ...Array.from(set)
        .sort()
        .map((s) => ({ value: s, label: s })),
    ];
  }, [records]);

  const dateRangeOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      { value: 'all', label: 'Semua Tanggal' },
      { value: 'today', label: 'Hari Ini' },
      { value: '7d', label: '7 Hari Terakhir' },
      { value: '30d', label: '30 Hari Terakhir' },
    ],
    []
  );

  const printStatusOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      { value: 'all', label: 'Semua Status Cetak' },
      { value: 'printed', label: 'Sudah Dicetak' },
      { value: 'unprinted', label: 'Belum Dicetak' },
    ],
    []
  );

  const filteredRecords = useMemo(() => {
    const nowMs = Date.now();
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (dateRange === 'today' && getLocalDateKey(r.created_at) !== todayKey) return false;
      if (dateRange === '7d') {
        const ts = new Date(r.created_at).getTime();
        if (!Number.isNaN(ts) && nowMs - ts > 7 * 86400_000) return false;
      }
      if (dateRange === '30d') {
        const ts = new Date(r.created_at).getTime();
        if (!Number.isNaN(ts) && nowMs - ts > 30 * 86400_000) return false;
      }
      if (printStatus === 'printed' && (Number(r.print_count) || 0) <= 0) return false;
      if (printStatus === 'unprinted' && (Number(r.print_count) || 0) > 0) return false;
      if (picFilter !== 'ALL' && (r.pic_store || '').trim() !== picFilter) return false;
      if (courierFilter !== 'ALL' && (r.ekspedisi || '').trim() !== courierFilter) return false;
      if (userIsAdmin && adminViewAllStores && storeFilter !== 'ALL' && r.store_name !== storeFilter) {
        return false;
      }
      if (q) {
        const hay = [
          r.id_paket,
          r.penerima_nama,
          r.penerima_telp,
          r.penerima_alamat,
          r.deskripsi,
          r.ekspedisi,
          r.pic_store,
          r.pengirim_nama,
          r.store_name,
          r.created_by_username,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    records,
    dateRange,
    todayKey,
    printStatus,
    picFilter,
    courierFilter,
    storeFilter,
    userIsAdmin,
    adminViewAllStores,
    searchQuery,
  ]);

  const activeFilterCount =
    (dateRange !== 'all' ? 1 : 0) +
    (printStatus !== 'all' ? 1 : 0) +
    (picFilter !== 'ALL' ? 1 : 0) +
    (courierFilter !== 'ALL' ? 1 : 0) +
    (userIsAdmin && adminViewAllStores && storeFilter !== 'ALL' ? 1 : 0);

  const hasAnyFilter = activeFilterCount > 0 || Boolean(searchQuery.trim());

  const resetFilters = () => {
    setSearchQuery('');
    setDateRange('all');
    setPrintStatus('all');
    setPicFilter('ALL');
    setCourierFilter('ALL');
    setStoreFilter('ALL');
  };

  const allFilteredSelected =
    filteredRecords.length > 0 && filteredRecords.every((r) => selectedIds.has(r.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredRecords.map((r) => r.id)));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedRecords = useMemo(
    () => records.filter((r) => selectedIds.has(r.id)),
    [records, selectedIds]
  );

  const exportCsv = (rows: StoreLabelPaketRecord[], suffix = 'rekap') => {
    if (rows.length === 0) return;
    const headers = [
      'Tanggal Input',
      'ID Paket',
      'Store',
      'PIC Store',
      'Ekspedisi',
      'Nama Penerima',
      'No. Telp Penerima',
      'Alamat Penerima',
      'Isi Paket',
      'Nama Pengirim',
      'No. Telp Pengirim',
      'Status Cetak',
      'Jumlah Cetak',
      'Terakhir Dicetak',
      'Akun Input',
      'Sumber Input',
    ];
    const dataRows = rows.map((r) => [
      formatDateTimeShort(r.created_at),
      r.id_paket,
      r.store_name || '-',
      r.pic_store || '-',
      r.ekspedisi || '-',
      r.penerima_nama,
      r.penerima_telp || '',
      r.penerima_alamat,
      r.deskripsi || '',
      r.pengirim_nama || '',
      r.pengirim_telp || '',
      (Number(r.print_count) || 0) > 0 ? 'Sudah Dicetak' : 'Belum Dicetak',
      String(Number(r.print_count) || 0),
      r.last_printed_at ? formatDateTimeShort(r.last_printed_at) : '-',
      r.created_by_username || '-',
      r.source_mode === 'csv_import' ? 'Import CSV' : 'Manual',
    ]);
    const csvContent =
      '\uFEFF' +
      [
        headers.join(','),
        ...dataRows.map((row) =>
          row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')
        ),
      ].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `histori_label_paket_${suffix}_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingBusy(true);
    try {
      await onDeleteRecord(deleteTarget);
      setSelectedIds((prev) => {
        if (!prev.has(deleteTarget.id)) return prev;
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      if (detailRecord?.id === deleteTarget.id) setDetailRecord(null);
      setDeleteTarget(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  const myUsername = String(session?.username || '').trim();

  return (
    <div className="space-y-2.5 sm:space-y-3 print:hidden">
      {/* Header & Toolbar Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3 shadow-2xs">
        {/* Baris 1: Judul + Kontrol (Anti-Collision Flexbox, maks 4 kontrol kanan) */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-[200px] flex-1">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Histori Label Paket
            </h3>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredRecords.length}
              {filteredRecords.length !== records.length ? ` / ${records.length}` : ''} label
            </span>

            {userIsAdmin ? (
              <div className="inline-flex items-center rounded-full p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    onToggleAdminScope(false);
                    setStoreFilter('ALL');
                    setSelectedIds(new Set());
                  }}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    !adminViewAllStores
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Data Saya
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onToggleAdminScope(true);
                    setSelectedIds(new Set());
                  }}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    adminViewAllStores
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Semua Store
                </button>
              </div>
            ) : (
              myUsername && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  <Lock className="w-2.5 h-2.5 shrink-0" />
                  <span>Khusus akun @{myUsername}</span>
                </span>
              )
            )}
          </div>

          {/* Grup Aksi Kanan (TANPA shrink-0, maks 4 kontrol) */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onCreateNew}
              className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Buat Label</span>
            </button>

            <button
              type="button"
              onClick={() => onRefresh(true)}
              disabled={loading}
              className="h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              title="Muat ulang histori"
              aria-label="Muat ulang histori"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              ref={utilBtnRef}
              type="button"
              onClick={() => setUtilMenuOpen((v) => !v)}
              className="h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center justify-center cursor-pointer"
              title="Menu lainnya"
              aria-label="Menu lainnya"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            <ResponsiveMenuPopover
              isOpen={utilMenuOpen}
              onClose={() => setUtilMenuOpen(false)}
              triggerRef={utilBtnRef}
              title="Aksi Rekap Histori"
            >
              <div className="p-1.5 space-y-1">
                <button
                  type="button"
                  disabled={filteredRecords.length === 0}
                  onClick={() => {
                    exportCsv(filteredRecords, hasAnyFilter ? 'terfilter' : 'semua');
                    setUtilMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Export CSV Rekap ({filteredRecords.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRefresh(true);
                    setUtilMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Muat Ulang Penuh</span>
                </button>
              </div>
            </ResponsiveMenuPopover>

            {/* Segmented 2-Mode Switcher */}
            <div className="inline-flex items-center rounded-lg p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`h-8 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                aria-label="Mode Tabel"
              >
                <Table className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('card')}
                className={`h-8 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === 'card'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                aria-label="Mode Kartu"
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Kartu</span>
              </button>
            </div>
          </div>
        </div>

        {/* Strip Ringkasan Datar Klik-Filter (Anti-SLOP) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            {
              label: 'Total Histori',
              value: kpiCounts.total,
              active: dateRange === 'all' && printStatus === 'all',
              onClick: () => {
                setDateRange('all');
                setPrintStatus('all');
              },
            },
            {
              label: 'Hari Ini',
              value: kpiCounts.today,
              active: dateRange === 'today',
              onClick: () => setDateRange((prev) => (prev === 'today' ? 'all' : 'today')),
            },
            {
              label: 'Sudah Dicetak',
              value: kpiCounts.printed,
              active: printStatus === 'printed',
              onClick: () => setPrintStatus((prev) => (prev === 'printed' ? 'all' : 'printed')),
            },
            {
              label: 'Belum Dicetak',
              value: kpiCounts.unprinted,
              active: printStatus === 'unprinted',
              onClick: () => setPrintStatus((prev) => (prev === 'unprinted' ? 'all' : 'unprinted')),
            },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.onClick}
              aria-pressed={stat.active}
              className={`px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                stat.active
                  ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                  : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div
                className={`text-[10.5px] font-semibold ${
                  stat.active
                    ? 'text-slate-300 dark:text-slate-600'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {stat.label}
              </div>
              <div className="text-base sm:text-lg font-extrabold tabular-nums leading-tight mt-0.5">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        {/* Bar Pencarian + Filter Collapsible */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari ID paket, penerima, alamat, ekspedisi, atau nama PIC..."
              className="w-full h-9 pl-9 pr-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsFilterOpen((v) => !v)}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              isFilterOpen || activeFilterCount > 0
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5 shrink-0" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0 rounded-full bg-indigo-600 text-white text-[10px] font-bold tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 px-2.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Panel Filter Lanjutan */}
        {isFilterOpen && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Rentang Tanggal
              </label>
              <ResponsiveSelect
                options={dateRangeOptions}
                value={dateRange}
                onChange={(v) => setDateRange(v as DateRangeFilter)}
                ariaLabel="Filter Rentang Tanggal"
                title="Rentang Tanggal"
                size="sm"
                className="w-full"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Status Cetak
              </label>
              <ResponsiveSelect
                options={printStatusOptions}
                value={printStatus}
                onChange={(v) => setPrintStatus(v as PrintStatusFilter)}
                ariaLabel="Filter Status Cetak"
                title="Status Cetak"
                size="sm"
                className="w-full"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                PIC Store
              </label>
              <ResponsiveSelect
                options={picOptions}
                value={picFilter}
                onChange={setPicFilter}
                ariaLabel="Filter PIC Store"
                title="PIC Store"
                size="sm"
                className="w-full"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Ekspedisi
              </label>
              <ResponsiveSelect
                options={courierOptions}
                value={courierFilter}
                onChange={setCourierFilter}
                ariaLabel="Filter Ekspedisi"
                title="Ekspedisi"
                size="sm"
                className="w-full"
              />
            </div>

            {userIsAdmin && adminViewAllStores && (
              <div>
                <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Store
                </label>
                <ResponsiveSelect
                  options={storeOptions}
                  value={storeFilter}
                  onChange={setStoreFilter}
                  ariaLabel="Filter Store"
                  title="Store"
                  size="sm"
                  className="w-full"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Contextual Batch Action Bar */}
      {selectedRecords.length > 0 && (
        <div className="bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200 tabular-nums">
            {selectedRecords.length} label dipilih
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={printingBusy}
              onClick={() => void onReprintLabels(selectedRecords)}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {printingBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Printer className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Cetak Ulang ({selectedRecords.length}) Label A6</span>
            </button>
            <button
              type="button"
              onClick={() => exportCsv(selectedRecords, 'pilihan')}
              className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal Pilih
            </button>
          </div>
        </div>
      )}

      {/* Body: Loading / Empty / Table or Card View */}
      {loading && records.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 flex flex-col items-center justify-center gap-2 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <p className="text-xs font-semibold">Memuat histori label paket...</p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2">
          <History className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600 stroke-1" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
            {hasAnyFilter ? 'Tidak ada data yang cocok dengan filter.' : 'Belum ada histori label paket.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {hasAnyFilter
              ? 'Coba ubah kata kunci pencarian atau tekan Reset untuk melihat semua histori.'
              : isStoreUser
              ? 'Setiap label yang Anda simpan atau cetak dari tab Buat Label akan tersimpan rapi di sini.'
              : 'Belum ada label paket yang tersimpan untuk tampilan ini.'}
          </p>
          <div className="pt-2">
            {hasAnyFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="h-9 px-3.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Reset Filter
              </button>
            ) : (
              <button
                type="button"
                onClick={onCreateNew}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Buat Label Pertama</span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs overflow-x-clip">
          {/* Desktop Executive Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full lg:table-fixed min-w-[960px] text-left border-collapse [&_th]:overflow-hidden [&_td]:overflow-hidden">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="w-[4%] px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      aria-label="Pilih semua label"
                    />
                  </th>
                  <th className="w-[17%] px-3 py-2.5">ID Paket &amp; Waktu</th>
                  <th className="w-[27%] px-3 py-2.5">Penerima &amp; Alamat</th>
                  <th className="w-[21%] px-3 py-2.5">Ekspedisi &amp; Isi Paket</th>
                  <th className="w-[17%] px-3 py-2.5">PIC Store &amp; Cetak</th>
                  <th className="w-[14%] px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredRecords.map((rec) => {
                  const isChecked = selectedIds.has(rec.id);
                  const isPrinted = (Number(rec.print_count) || 0) > 0;
                  return (
                    <tr
                      key={rec.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                        isChecked ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                      }`}
                    >
                      <td className="px-3 py-3 text-center align-top">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectRow(rec.id)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer mt-0.5"
                          aria-label={`Pilih ${rec.id_paket}`}
                        />
                      </td>
                      <td className="px-3 py-3 align-top">
                        <button
                          type="button"
                          onClick={() => setDetailRecord(rec)}
                          className="font-mono font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 truncate max-w-full block text-left cursor-pointer"
                          title={rec.id_paket}
                        >
                          {rec.id_paket || '-'}
                        </button>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {formatDateTimeShort(rec.created_at)}
                        </div>
                        {userIsAdmin && adminViewAllStores && rec.store_name && (
                          <div className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 mt-0.5 truncate" title={rec.store_name}>
                            {rec.store_name}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <div className="font-bold text-slate-900 dark:text-white truncate" title={rec.penerima_nama}>
                          {rec.penerima_nama}
                        </div>
                        {rec.penerima_telp && (
                          <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {rec.penerima_telp}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5 leading-snug" title={rec.penerima_alamat}>
                          {rec.penerima_alamat || '-'}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <div className="inline-flex max-w-full items-center px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-bold">
                          <span className="truncate">{rec.ekspedisi || '-'}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-1 leading-snug" title={rec.deskripsi || '-'}>
                          {rec.deskripsi || '-'}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <div className="flex items-center gap-1 min-w-0">
                          <UserCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate" title={rec.pic_store || '-'}>
                            {rec.pic_store || '-'}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {isPrinted ? (
                            <span className="inline-flex max-w-full items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[9.5px] font-bold">
                              <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">Dicetak {rec.print_count}x</span>
                            </span>
                          ) : (
                            <span className="inline-flex max-w-full items-center px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[9.5px] font-bold">
                              Belum Dicetak
                            </span>
                          )}
                          {pendingOutboxIds?.has(rec.id) && (
                            <span className="inline-flex max-w-full items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-[9.5px] font-bold">
                              <CloudUpload className="w-2.5 h-2.5 shrink-0" />
                              <span>Antre Sync</span>
                            </span>
                          )}
                        </div>
                        {rec.source_mode === 'csv_import' && (
                          <div className="text-[9.5px] text-slate-400 mt-0.5">Import CSV</div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={printingBusy}
                            onClick={() => void onReprintLabels([rec])}
                            className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            <Printer className="w-3 h-3 shrink-0" />
                            <span>Cetak</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActionRecord(rec)}
                            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center justify-center cursor-pointer shrink-0"
                            aria-label="Aksi lainnya"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact List-Table (ZERO Horizontal Scroll) */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredRecords.map((rec) => {
              const isPrinted = (Number(rec.print_count) || 0) > 0;
              return (
                <div
                  key={rec.id}
                  onClick={() => setDetailRecord(rec)}
                  className="p-3 flex items-start justify-between gap-2 active:bg-slate-50 dark:active:bg-slate-800/50 cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {rec.penerima_nama}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {pendingOutboxIds?.has(rec.id) && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-[9px] font-bold">
                            <CloudUpload className="w-2.5 h-2.5 shrink-0" />
                            <span>Antre</span>
                          </span>
                        )}
                        {isPrinted ? (
                          <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[9.5px] font-bold">
                            {rec.print_count}x
                          </span>
                        ) : (
                          <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[9.5px] font-bold">
                            Baru
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {rec.id_paket}
                      </span>
                      {rec.ekspedisi ? ` · ${rec.ekspedisi}` : ''}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                      {[`PIC: ${rec.pic_store || '-'}`, rec.deskripsi || ''].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActionRecord(rec);
                    }}
                    className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label="Aksi lainnya"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Mode Kartu (Single-Elevation App Cards) */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3.5">
          {filteredRecords.map((rec) => {
            const isChecked = selectedIds.has(rec.id);
            const isPrinted = (Number(rec.print_count) || 0) > 0;
            return (
              <div
                key={rec.id}
                className={`rounded-2xl border bg-white dark:bg-slate-900 shadow-2xs flex flex-col overflow-hidden transition-colors ${
                  isChecked
                    ? 'border-indigo-400 dark:border-indigo-600'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Lapis 1: Header */}
                <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectRow(rec.id)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                      aria-label={`Pilih ${rec.id_paket}`}
                    />
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {rec.id_paket}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {formatDateTimeShort(rec.created_at)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {pendingOutboxIds?.has(rec.id) && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-[9.5px] font-bold">
                        <CloudUpload className="w-2.5 h-2.5 shrink-0" />
                        <span>Antre Sync</span>
                      </span>
                    )}
                    {isPrinted ? (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                        Dicetak {rec.print_count}x
                      </span>
                    ) : (
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold">
                        Belum Dicetak
                      </span>
                    )}
                  </div>
                </div>

                {/* Lapis 2: Subjek & Rute */}
                <div
                  className="px-3.5 py-2.5 flex-1 space-y-1.5 cursor-pointer"
                  onClick={() => setDetailRecord(rec)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {rec.penerima_nama}
                    </h4>
                    <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9.5px] font-bold">
                      {rec.ekspedisi || '-'}
                    </span>
                  </div>
                  {rec.penerima_telp && (
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {rec.penerima_telp}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
                    {rec.penerima_alamat || '-'}
                  </p>
                  {rec.deskripsi && (
                    <p className="text-[11px] text-indigo-600 dark:text-indigo-400 line-clamp-1 font-medium">
                      Isi: {rec.deskripsi}
                    </p>
                  )}
                </div>

                {/* Lapis 4: Strip 2 Kolom (PIC Store | Pengirim) */}
                <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 text-[10.5px]">
                  <div className="px-3 py-2 min-w-0">
                    <div className="text-[9.5px] font-semibold uppercase text-slate-400">
                      PIC Store
                    </div>
                    <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                      {rec.pic_store || '-'}
                    </div>
                  </div>
                  <div className="px-3 py-2 min-w-0">
                    <div className="text-[9.5px] font-semibold uppercase text-slate-400">
                      Pengirim
                    </div>
                    <div className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {rec.pengirim_nama || rec.store_name || '-'}
                    </div>
                  </div>
                </div>

                {/* Lapis 5: Footer 2 Kontrol */}
                <div className="px-3 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={printingBusy}
                    onClick={() => void onReprintLabels([rec])}
                    className="flex-1 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" />
                    <span>Cetak A6</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionRecord(rec)}
                    className="h-9 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Aksi</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Action Sheet (Mobile Bottom Sheet / Desktop Grouped Modal) */}
      {actionRecord && (
        <div
          className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActionRecord(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center pt-2.5 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {actionRecord.penerima_nama}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {actionRecord.id_paket} · PIC: {actionRecord.pic_store || '-'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActionRecord(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Tutup menu aksi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-3 text-xs">
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Cetak &amp; Detail
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const rec = actionRecord;
                    setActionRecord(null);
                    void onReprintLabels([rec]);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Cetak Ulang Label A6</div>
                    <div className="text-[10.5px] text-slate-500">Nama PIC Store tidak ikut tercetak pada label.</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rec = actionRecord;
                    setActionRecord(null);
                    setDetailRecord(rec);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-slate-500 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Lihat Detail Lengkap</div>
                    <div className="text-[10.5px] text-slate-500">Pratinjau QR, penerima, isi paket, &amp; riwayat cetak.</div>
                  </div>
                </button>
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Gunakan Lagi
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const rec = actionRecord;
                    setActionRecord(null);
                    onDuplicateToForm(rec);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-slate-500 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Muat ke Form (Duplikat)</div>
                    <div className="text-[10.5px] text-slate-500">Salin data penerima untuk membuat label dengan ID baru.</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rec = actionRecord;
                    setActionRecord(null);
                    void onSaveRecipientToAutoFill(rec);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4 text-amber-500 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Simpan ke Auto-Fill Saya</div>
                    <div className="text-[10.5px] text-slate-500">Khusus akun login ini, tidak terlihat akun lain.</div>
                  </div>
                </button>
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Pengelolaan
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const rec = actionRecord;
                    setActionRecord(null);
                    onEditRecord(rec);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Edit2 className="w-4 h-4 text-slate-500 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Edit Data Histori</div>
                    <div className="text-[10.5px] text-slate-500">Perbaiki alamat, isi paket, ekspedisi, atau nama PIC.</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rec = actionRecord;
                    setActionRecord(null);
                    setDeleteTarget(rec);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <div>
                    <div className="font-bold text-rose-600 dark:text-rose-400">Hapus Histori</div>
                    <div className="text-[10.5px] text-slate-500">Hapus permanen data label ini dari histori.</div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal / Bottom Sheet */}
      {detailRecord && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDetailRecord(null)}
        >
          <div
            className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white font-mono truncate">
                    {detailRecord.id_paket}
                  </div>
                  {pendingOutboxIds?.has(detailRecord.id) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-[10px] font-bold">
                      <CloudUpload className="w-3 h-3 shrink-0" />
                      <span>Antre Sync (Offline)</span>
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Input: {formatDateTimeShort(detailRecord.created_at)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecord(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Tutup detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              {/* Penerima & QR */}
              <div className="flex flex-col sm:flex-row gap-3 items-start p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Penerima</div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {detailRecord.penerima_nama}
                  </div>
                  {detailRecord.penerima_telp && (
                    <div className="font-mono text-slate-600 dark:text-slate-300">
                      {detailRecord.penerima_telp}
                    </div>
                  )}
                  <div className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {detailRecord.penerima_alamat || '-'}
                  </div>
                </div>
                <div className="shrink-0 bg-white p-2 rounded-lg border border-slate-200 flex flex-col items-center">
                  <QrCodeImage
                    text={detailRecord.qr_content || `Manual paket + ID: ${detailRecord.id_paket}`}
                    size={76}
                  />
                  <span className="text-[9px] font-mono text-slate-600 mt-1">
                    {detailRecord.ekspedisi || '-'}
                  </span>
                </div>
              </div>

              {/* Detail Pengirim & Rekap PIC Store */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Pengirim (Tercetak di Label)
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {detailRecord.pengirim_nama || '-'}
                  </div>
                  <div className="font-mono text-slate-500 dark:text-slate-400">
                    {detailRecord.pengirim_telp || '-'}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-indigo-950/30 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                    <UserCheck className="w-3 h-3 shrink-0" />
                    <span>Nama PIC Store (Histori)</span>
                  </div>
                  <div className="font-extrabold text-slate-900 dark:text-white">
                    {detailRecord.pic_store || '-'}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Penanda penginput · tidak ikut tercetak pada label A6
                  </div>
                </div>
              </div>

              {/* Isi Paket */}
              <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Isi / Catatan Paket
                </div>
                <div className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                  {detailRecord.deskripsi || '-'}
                </div>
              </div>

              {/* Metadata Cetak & Akun */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] pt-1">
                <div>
                  <span className="text-slate-400 block text-[10px]">Status Cetak</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    {(Number(detailRecord.print_count) || 0) > 0
                      ? `Dicetak ${detailRecord.print_count}x`
                      : 'Belum Dicetak'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Terakhir Dicetak</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {detailRecord.last_printed_at
                      ? formatDateTimeShort(detailRecord.last_printed_at)
                      : '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Akun Input</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    @{detailRecord.created_by_username || '-'}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
              <button
                type="button"
                disabled={printingBusy}
                onClick={() => void onReprintLabels([detailRecord])}
                className="flex-1 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>Cetak Ulang Label A6</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const rec = detailRecord;
                  setDetailRecord(null);
                  onEditRecord(rec);
                }}
                className="h-10 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5 shrink-0" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const rec = detailRecord;
                  setDetailRecord(null);
                  setActionRecord(rec);
                }}
                className="h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center cursor-pointer"
                aria-label="Aksi lainnya"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[80] bg-black/45 flex items-center justify-center p-4"
          onClick={() => !deletingBusy && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Hapus Histori Label?
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Label <strong className="font-mono">{deleteTarget.id_paket}</strong> untuk{' '}
                <strong>{deleteTarget.penerima_nama}</strong> akan dihapus permanen dari histori.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void confirmDelete()}
                className="h-9 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deletingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
