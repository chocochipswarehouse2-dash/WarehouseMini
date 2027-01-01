import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  RefreshCw,
  MoreHorizontal,
  Barcode,
  FileSpreadsheet,
  Presentation,
  Download,
  RotateCcw,
  LayoutList,
  LayoutGrid,
  Send,
  Truck,
  Search,
  X,
  ArrowUpDown,
  Filter,
  Printer,
  FileText,
  Scissors,
  CheckSquare,
  Square,
  SlidersHorizontal,
  Layers,
} from 'lucide-react';
import { ManualCourierGroup } from '../../types';
import { MANUAL_COURIER_GROUP_LABELS, MANUAL_COURIER_GROUP_ORDER } from '../../services/gasManualShipment';
import { OutletContactInfo } from '../../services/gasManualShipment';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';
import { PageInfoButton } from '../common/PageInfoButton';
import { useWorkspacePane } from '../../contexts/WorkspacePaneContext';

export type RekapStageTab = 'baru' | 'diproses' | 'menunggu_pickup' | 'selesai' | 'batal' | 'semua';
export type RekapStoreDirection = 'all' | 'outgoing' | 'incoming';
export type RekapOrderTypeFilter = 'all' | 'manual_shipment' | 'manual_pure' | 'manual_with_alter' | 'alteration_repair';
export type RekapPrintStatusFilter =
  | 'all'
  | 'unprinted_label'
  | 'printed_label'
  | 'unprinted_picking'
  | 'printed_picking'
  | 'incomplete_print'
  | 'complete_print';
export type RekapDealposSjFilter = 'all' | 'need_sj' | 'has_sj';
export type RekapSoldStatusFilter = 'all' | 'has_sold';
export type RekapResiFilter = 'all' | 'HAS_RESI' | 'NO_RESI';
export type RekapSortBy =
  | 'newest'
  | 'oldest'
  | 'store_asc'
  | 'store_desc'
  | 'customer_asc'
  | 'customer_desc'
  | 'courier_asc'
  | 'qty_desc'
  | 'qty_asc'
  | 'unprinted_first'
  | 'target_alter_asc';

export interface RekapToolbarProps {
  viewMode: 'table' | 'card';
  onSetViewMode: (mode: 'table' | 'card') => void;
  filteredOrdersCount: number;
  directionScopedOrdersCount: number;
  scopedOrdersCount: number;
  loading: boolean;
  userIsAdmin: boolean;
  isStoreUser: boolean;
  userAssignedStore?: string | null;

  // Stage & counts
  countBaru: number;
  countDiproses: number;
  countMenungguPickup: number;
  countSelesai: number;
  countBatal: number;
  countOutgoing: number;
  countIncoming: number;
  totalManualPureCount: number;
  totalManualWithAlterCount: number;
  totalArCount: number;
  unassignedResiCount: number;
  unprintedLabelCount: number;
  unprintedPickingCount: number;
  printedLabelCount: number;
  pendingSjCount: number;
  unprintedPickingFilteredCount: number;

  // Active stage & filters
  stageTab: RekapStageTab;
  onSetStageTab: (tab: RekapStageTab) => void;
  filterStoreDirection: RekapStoreDirection;
  onSelectStoreDirection: (dir: RekapStoreDirection) => void;
  filterOrderType: RekapOrderTypeFilter;
  onSetFilterOrderType: (val: RekapOrderTypeFilter) => void;
  filterPrintStatus: RekapPrintStatusFilter;
  onSetFilterPrintStatus: (val: RekapPrintStatusFilter) => void;
  searchTerm: string;
  onSetSearchTerm: (val: string) => void;
  sortBy: RekapSortBy;
  onSetSortBy: (val: RekapSortBy) => void;
  isFilterExpanded: boolean;
  onToggleFilterExpanded: () => void;
  filterStore: string;
  onSetFilterStore: (val: string) => void;
  filterJasaKirim: string;
  onSetFilterJasaKirim: (val: string) => void;
  filterCourierGroup: 'ALL' | ManualCourierGroup;
  onSetFilterCourierGroup: (val: 'ALL' | ManualCourierGroup) => void;
  filterResi: RekapResiFilter;
  onSetFilterResi: (val: RekapResiFilter) => void;
  filterSeqDate: string;
  onSetFilterSeqDate: (val: string) => void;
  uniqueSeqDates: string[];
  filterBatchId: string;
  onSetFilterBatchId: (val: string) => void;
  uniqueBatches: string[];
  nextSeqEstimate: number;
  filterStatus: string;
  onSetFilterStatus: (val: string) => void;
  filterAlterStatus: string;
  onSetFilterAlterStatus: (val: string) => void;
  filterDealposSj: RekapDealposSjFilter;
  onSetFilterDealposSj: (val: RekapDealposSjFilter) => void;
  filterSoldStatus: RekapSoldStatusFilter;
  onSetFilterSoldStatus: (val: RekapSoldStatusFilter) => void;
  filterStartDate: string;
  onSetFilterStartDate: (val: string) => void;
  filterEndDate: string;
  onSetFilterEndDate: (val: string) => void;
  onResetAllFilters: () => void;

  // Lists
  outlets: Array<{ id?: string; nama: string; kode?: string; no_wa?: string }>;
  jasaKirimList: string[];

  // Utility menu & modal triggers
  isUtilsMenuOpen: boolean;
  onSetUtilsMenuOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  onOpenBulkResi: () => void;
  onOpenBulkSj: () => void;
  onOpenSopPresentation: () => void;
  onExportCsv: () => void;
  onRefreshDelta: () => void;
  onForceReload: () => void;

  // Batch & Quick Print / Process Actions
  isSendingPickingWa: boolean;
  onOpenProcessBatchModal: () => void;
  onOpenReprintChecklistModal: () => void;
  onOpenReprintPickingSjModal: () => void;
  onQuickPrintMassLabel: () => void;
  onQuickPrintMassPicking: () => void;
  onQuickSendPickingWaGroup: () => void;

  // Selection state
  selectedCount: number;
  selectedAlterCount: number;
  isAllFilteredSelected: boolean;
  isSomeFilteredSelected: boolean;
  onToggleSelectAllFiltered: () => void;
  onUnselectAll: () => void;
  onBatchPrintSjStruk: () => void;
  onBatchPrintPicking: () => void;
  onBatchSendPickingWaGroup: () => void;
  onBatchPrintLabel: () => void;
  onBatchPrintAlterSpk: () => void;
}

export const RekapToolbar: React.FC<RekapToolbarProps> = ({
  viewMode,
  onSetViewMode,
  filteredOrdersCount,
  directionScopedOrdersCount,
  scopedOrdersCount,
  loading,
  userIsAdmin,
  isStoreUser,
  userAssignedStore,
  countBaru,
  countDiproses,
  countMenungguPickup,
  countSelesai,
  countBatal,
  countOutgoing,
  countIncoming,
  totalManualPureCount,
  totalManualWithAlterCount,
  totalArCount,
  unassignedResiCount,
  unprintedLabelCount,
  unprintedPickingCount,
  pendingSjCount,
  stageTab,
  onSetStageTab,
  filterStoreDirection,
  onSelectStoreDirection,
  filterOrderType,
  onSetFilterOrderType,
  filterPrintStatus,
  onSetFilterPrintStatus,
  searchTerm,
  onSetSearchTerm,
  sortBy,
  onSetSortBy,
  isFilterExpanded,
  onToggleFilterExpanded,
  filterStore,
  onSetFilterStore,
  filterJasaKirim,
  onSetFilterJasaKirim,
  filterCourierGroup,
  onSetFilterCourierGroup,
  filterResi,
  onSetFilterResi,
  filterSeqDate,
  onSetFilterSeqDate,
  uniqueSeqDates,
  filterBatchId,
  onSetFilterBatchId,
  uniqueBatches,
  nextSeqEstimate,
  filterStatus,
  onSetFilterStatus,
  filterAlterStatus,
  onSetFilterAlterStatus,
  filterDealposSj,
  onSetFilterDealposSj,
  filterSoldStatus,
  onSetFilterSoldStatus,
  filterStartDate,
  onSetFilterStartDate,
  filterEndDate,
  onSetFilterEndDate,
  onResetAllFilters,
  outlets,
  jasaKirimList,
  isUtilsMenuOpen,
  onSetUtilsMenuOpen,
  onOpenBulkResi,
  onOpenBulkSj,
  onOpenSopPresentation,
  onExportCsv,
  onRefreshDelta,
  onForceReload,
  isSendingPickingWa,
  onOpenProcessBatchModal,
  onOpenReprintChecklistModal,
  onOpenReprintPickingSjModal,
  onQuickPrintMassLabel,
  onQuickPrintMassPicking,
  onQuickSendPickingWaGroup,
  selectedCount,
  selectedAlterCount,
  isAllFilteredSelected,
  onToggleSelectAllFiltered,
  onUnselectAll,
  onBatchPrintSjStruk,
  onBatchPrintPicking,
  onBatchSendPickingWaGroup,
  onBatchPrintLabel,
  onBatchPrintAlterSpk,
}) => {
  const utilsBtnRef = useRef<HTMLButtonElement>(null);
  const { isCompactPane } = useWorkspacePane();

  const activeFilterCount =
    (filterCourierGroup !== 'ALL' ? 1 : 0) +
    (filterResi !== 'all' ? 1 : 0) +
    (filterSeqDate !== 'ALL' ? 1 : 0) +
    (filterBatchId !== 'ALL' ? 1 : 0) +
    (filterOrderType !== 'all' ? 1 : 0) +
    (filterPrintStatus !== 'all' ? 1 : 0) +
    (filterStore !== 'all' ? 1 : 0) +
    (filterJasaKirim !== 'all' ? 1 : 0) +
    (filterStatus !== 'all' ? 1 : 0) +
    (filterAlterStatus !== 'all' ? 1 : 0) +
    (filterDealposSj !== 'all' ? 1 : 0) +
    (filterSoldStatus !== 'all' ? 1 : 0) +
    (filterStartDate ? 1 : 0) +
    (filterEndDate ? 1 : 0);

  const hasAnyFilterOrSort = Boolean(searchTerm) || sortBy !== 'newest' || activeFilterCount > 0;

  const statusTabs: Array<{ key: RekapStageTab; label: string; count: number }> = [
    { key: 'baru', label: 'Baru', count: countBaru },
    { key: 'diproses', label: 'Diproses', count: countDiproses },
    { key: 'menunggu_pickup', label: 'Menunggu Pickup/Drop', count: countMenungguPickup },
    { key: 'selesai', label: 'Selesai', count: countSelesai },
    { key: 'batal', label: 'Batal', count: countBatal },
    { key: 'semua', label: 'Semua', count: directionScopedOrdersCount },
  ];

  return (
    <div
      className={`bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors ${
        isCompactPane ? 'p-2.5 space-y-2' : 'p-3 sm:p-4 space-y-3'
      }`}
    >
      {/* 1. HEADER BAR: Title + Count + Quick Actions + View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 min-w-0">
        <div className={`${isCompactPane ? 'min-w-[160px]' : 'min-w-[240px]'} flex-1`}>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Rekap Pesanan Manual Shipment
            </h2>
            <PageInfoButton
              title={isStoreUser || !userIsAdmin ? 'Info Pesanan Toko' : 'Alur Manual / Alter'}
            >
              {isStoreUser || !userIsAdmin ? (
                <p>
                  Pantau pesanan toko Anda, cetak SJ Struk, tandai pengiriman ke gudang, dan bagikan resi ke customer.
                </p>
              ) : (
                <p>
                  <b>Cetak Picking A4</b> + <b>Label A6</b> → <b>Diproses</b> → <b>Scan Packing</b> →{' '}
                  <b>Menunggu Pickup/Drop</b> → <b>Input Resi / Jadwal Store</b> → <b>Selesai</b>.
                </p>
              )}
            </PageInfoButton>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredOrdersCount.toLocaleString('id-ID')}
              {filteredOrdersCount !== scopedOrdersCount ? ` / ${scopedOrdersCount.toLocaleString('id-ID')}` : ''}{' '}
              pesanan
            </span>
            {!userIsAdmin && userAssignedStore && (
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                Store: {userAssignedStore}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            {!isStoreUser && filteredOrdersCount > 0 && (
              <button
                type="button"
                onClick={onQuickPrintMassLabel}
                className="py-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center gap-1.5 h-9 cursor-pointer whitespace-nowrap"
                title="Cetak Label Pengiriman A6 (100×150mm)"
              >
                <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Label A6</span>
                {unprintedLabelCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold font-mono tabular-nums">
                    {unprintedLabelCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onRefreshDelta}
              disabled={loading}
              title="Sinkronkan data cloud & status picking"
              aria-label="Sinkronkan data"
              className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            </button>

            {/* Overflow Utility Menu (⋯) — Native Bottom Sheet on Mobile, Viewport-Clamped Popover on Desktop */}
            <div className="relative">
              <button
                ref={utilsBtnRef}
                type="button"
                onClick={() => onSetUtilsMenuOpen((prev) => !prev)}
                className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center justify-center cursor-pointer relative shrink-0"
                aria-label="Menu utilitas"
                aria-expanded={isUtilsMenuOpen}
              >
                <MoreHorizontal className="w-4 h-4" />
                {userIsAdmin && (unassignedResiCount > 0 || pendingSjCount > 0) && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-indigo-600 ring-2 ring-white dark:ring-slate-900" />
                )}
              </button>

              <ResponsiveMenuPopover
                isOpen={isUtilsMenuOpen}
                onClose={() => onSetUtilsMenuOpen(false)}
                triggerRef={utilsBtnRef}
                title="Utilitas Pesanan"
                subtitle="Resi massal, SJ DealPOS, cetak ulang & ekspor"
                desktopWidth={248}
              >
                {userIsAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onSetUtilsMenuOpen(false);
                        onOpenBulkResi();
                      }}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Barcode className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Input / Ubah Resi Massal</span>
                      </span>
                      {unassignedResiCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold font-mono shrink-0">
                          {unassignedResiCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSetUtilsMenuOpen(false);
                        onOpenBulkSj();
                      }}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Input SJ DealPOS Massal</span>
                      </span>
                      {pendingSjCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 text-[10px] font-bold font-mono shrink-0">
                          {pendingSjCount}
                        </span>
                      )}
                    </button>

                    {uniqueBatches.length > 0 && (
                      <>
                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                        <button
                          type="button"
                          onClick={() => {
                            onSetUtilsMenuOpen(false);
                            onOpenReprintChecklistModal();
                          }}
                          className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Cetak Ulang Ceklis A4</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSetUtilsMenuOpen(false);
                            onOpenReprintPickingSjModal();
                          }}
                          className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Cetak Ulang SJ Picking A4</span>
                        </button>
                      </>
                    )}

                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onSetUtilsMenuOpen(false);
                    onOpenSopPresentation();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Presentation className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Panduan SOP &amp; Alur Kerja</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSetUtilsMenuOpen(false);
                    onExportCsv();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Export Data CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSetUtilsMenuOpen(false);
                    onForceReload();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Muat Ulang Penuh</span>
                </button>
              </ResponsiveMenuPopover>
            </div>
          </div>

          {/* 2-Mode Toggle: Tabel & Kartu */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 h-9 shrink-0">
            <button
              type="button"
              onClick={() => onSetViewMode('table')}
              className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
              title="Tampilan Tabel"
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tabel</span>
            </button>
            <button
              type="button"
              onClick={() => onSetViewMode('card')}
              className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'card'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
              title="Tampilan Kartu"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kartu</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. STORE DIRECTION FILTER (Khusus Akun Store) */}
      {isStoreUser && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {[
            { id: 'all' as const, label: 'Semua', count: scopedOrdersCount },
            { id: 'outgoing' as const, label: 'Pesanan Toko Saya', count: countOutgoing, icon: Send },
            { id: 'incoming' as const, label: 'Fulfillment dari Toko Saya', count: countIncoming, icon: Truck },
          ].map((dir) => {
            const active = filterStoreDirection === dir.id;
            const Icon = dir.icon;
            return (
              <button
                key={dir.id}
                type="button"
                onClick={() => onSelectStoreDirection(dir.id)}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                {Icon && <Icon className="w-3 h-3 shrink-0" />}
                <span>{dir.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {dir.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. STAGE PILL TABS (Marketplace Fulfilment Style) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {statusTabs.map((tab) => {
          const active = stageTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onSetStageTab(tab.key)}
              className={`py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors shrink-0 border cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 4. SEARCH & COLLAPSIBLE FILTER TRIGGER */}
      <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => onSetSearchTerm(e.target.value)}
              placeholder="Cari No. Pesanan, #Urut, Batch, Resi, Penerima, SKU..."
              className="w-full pl-8 pr-7 py-1.5 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSetSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleFilterExpanded}
            className={`h-9 px-3 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              isFilterExpanded || activeFilterCount > 0
                ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-indigo-600 text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          {hasAnyFilterOrSort && (
            <button
              type="button"
              onClick={onResetAllFilters}
              className="hidden sm:inline-flex items-center h-9 px-2.5 rounded-lg text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
            >
              Reset
            </button>
          )}
        </div>

        {/* COLLAPSIBLE MARKETPLACE-STYLE FILTER PANEL (Desktop Inline) */}
        {isFilterExpanded && (
          <div className="hidden sm:block p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
            {/* Row 1: Opsi Pengiriman Pills + Store + Resi + SJ DealPOS */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1 flex items-center gap-1 shrink-0">
                  <Filter className="w-3 h-3" /> Opsi Pengiriman:
                </span>
                {(['ALL', ...MANUAL_COURIER_GROUP_ORDER] as const).map((g) => {
                  const active = filterCourierGroup === g;
                  const label = g === 'ALL' ? 'Semua' : MANUAL_COURIER_GROUP_LABELS[g];
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => onSetFilterCourierGroup(g)}
                      className={`py-1 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap border transition-colors shrink-0 cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {userIsAdmin && (
                  <select
                    value={filterStore}
                    onChange={(e) => onSetFilterStore(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="all">Store: Semua</option>
                    {outlets.map((o) => (
                      <option key={o.id || o.kode || o.nama} value={o.nama}>
                        Store: {o.nama}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={filterResi}
                  onChange={(e) => onSetFilterResi(e.target.value as RekapResiFilter)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  <option value="all">Resi: Semua</option>
                  <option value="HAS_RESI">Sudah Ada Resi</option>
                  <option value="NO_RESI">Belum Ada Resi</option>
                </select>

                <select
                  value={filterDealposSj}
                  onChange={(e) => onSetFilterDealposSj(e.target.value as RekapDealposSjFilter)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  <option value="all">SJ DealPOS: Semua</option>
                  <option value="need_sj">Butuh SJ DealPOS ({pendingSjCount})</option>
                  <option value="has_sj">Sudah Ada SJ DealPOS</option>
                </select>
              </div>
            </div>

            {/* Row 2: Tgl Proses, Batch, Jenis Pesanan, Status Cetak, Kurir Detail, Urutkan, Rentang Tanggal */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
              {uniqueSeqDates.length > 0 && (
                <select
                  value={filterSeqDate}
                  onChange={(e) => onSetFilterSeqDate(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 font-mono"
                >
                  <option value="ALL">Tgl Proses: Semua</option>
                  {uniqueSeqDates.map((d) => (
                    <option key={d} value={d}>
                      Tgl Proses: {d}
                    </option>
                  ))}
                </select>
              )}

              {uniqueBatches.length > 0 && (
                <select
                  value={filterBatchId}
                  onChange={(e) => onSetFilterBatchId(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 font-mono"
                >
                  <option value="ALL">Batch: Semua ({uniqueBatches.length})</option>
                  {uniqueBatches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={filterOrderType}
                onChange={(e) => onSetFilterOrderType(e.target.value as RekapOrderTypeFilter)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="all">Jenis: Semua</option>
                <option value="manual_shipment">Kirim Reguler ({totalManualPureCount})</option>
                <option value="manual_with_alter">Kirim + Alter ({totalManualWithAlterCount})</option>
                <option value="alteration_repair">Khusus Alter/Repair ({totalArCount})</option>
              </select>

              <select
                value={filterPrintStatus}
                onChange={(e) => onSetFilterPrintStatus(e.target.value as RekapPrintStatusFilter)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="all">Cetak: Semua</option>
                <option value="unprinted_label">Belum Cetak Label ({unprintedLabelCount})</option>
                <option value="unprinted_picking">Belum Cetak Picking ({unprintedPickingCount})</option>
                <option value="incomplete_print">Belum Lengkap 2 Cetak</option>
                <option value="complete_print">Sudah Lengkap 2 Cetak</option>
              </select>

              <select
                value={filterSoldStatus}
                onChange={(e) => onSetFilterSoldStatus(e.target.value as RekapSoldStatusFilter)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="all">Stok: Semua</option>
                <option value="has_sold">Ada Item Sold Out</option>
              </select>

              <select
                value={filterJasaKirim}
                onChange={(e) => onSetFilterJasaKirim(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="all">Kurir Spesifik: Semua</option>
                {jasaKirimList.map((jk) => (
                  <option key={jk} value={jk}>
                    {jk}
                  </option>
                ))}
              </select>

              <div className="relative">
                <ArrowUpDown className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={sortBy}
                  onChange={(e) => onSetSortBy(e.target.value as RekapSortBy)}
                  className="h-8 pl-7 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  <option value="newest">Urut: Terbaru</option>
                  <option value="oldest">Urut: Terlama (FIFO)</option>
                  <option value="unprinted_first">Urut: Belum Cetak</option>
                  <option value="courier_asc">Urut: Ekspedisi (A-Z)</option>
                  <option value="store_asc">Urut: Store (A-Z)</option>
                  <option value="customer_asc">Urut: Customer (A-Z)</option>
                  <option value="qty_desc">Urut: Qty Terbanyak</option>
                  <option value="target_alter_asc">Urut: Target Alter</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Tgl Order:</span>
                <input
                  type="date"
                  value={filterStartDate}
                  onChange={(e) => onSetFilterStartDate(e.target.value)}
                  className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-200"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="date"
                  value={filterEndDate}
                  onChange={(e) => onSetFilterEndDate(e.target.value)}
                  className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-200"
                />
              </div>
            </div>
          </div>
        )}

        {/* MOBILE NATIVE SLIDE-UP BOTTOM SHEET FILTER (< 640px) */}
        {isFilterExpanded &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="sm:hidden fixed inset-0 z-[135] flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] animate-in fade-in duration-150 print:hidden"
              onClick={onToggleFilterExpanded}
              role="dialog"
              aria-modal="true"
              aria-label="Filter Rekap Pesanan"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-6 duration-200"
              >
                {/* Drag Handle */}
                <div className="flex justify-center pt-2.5 pb-1 shrink-0">
                  <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
                </div>

                {/* Sheet Header */}
                <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Filter &amp; Urutkan Pesanan
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Menampilkan {filteredOrdersCount.toLocaleString('id-ID')} pesanan
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleFilterExpanded}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                    aria-label="Tutup filter"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Sheet Scroll Body */}
                <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5 text-xs">
                  {/* Opsi Pengiriman */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      Opsi Pengiriman
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(['ALL', ...MANUAL_COURIER_GROUP_ORDER] as const).map((g) => {
                        const active = filterCourierGroup === g;
                        const label = g === 'ALL' ? 'Semua' : MANUAL_COURIER_GROUP_LABELS[g];
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() => onSetFilterCourierGroup(g)}
                            className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2-Column Filter Grid */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {userIsAdmin && (
                      <div className="space-y-1 col-span-2">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Store Pengirim
                        </label>
                        <select
                          value={filterStore}
                          onChange={(e) => onSetFilterStore(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <option value="all">Semua Store</option>
                          {outlets.map((o) => (
                            <option key={o.id || o.kode || o.nama} value={o.nama}>
                              {o.nama}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Status Resi
                      </label>
                      <select
                        value={filterResi}
                        onChange={(e) => onSetFilterResi(e.target.value as RekapResiFilter)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="all">Semua Resi</option>
                        <option value="HAS_RESI">Sudah Ada Resi</option>
                        <option value="NO_RESI">Belum Ada Resi</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        SJ DealPOS
                      </label>
                      <select
                        value={filterDealposSj}
                        onChange={(e) => onSetFilterDealposSj(e.target.value as RekapDealposSjFilter)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="all">Semua SJ</option>
                        <option value="need_sj">Butuh SJ ({pendingSjCount})</option>
                        <option value="has_sj">Sudah Ada SJ</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Jenis Pesanan
                      </label>
                      <select
                        value={filterOrderType}
                        onChange={(e) => onSetFilterOrderType(e.target.value as RekapOrderTypeFilter)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="all">Semua Jenis</option>
                        <option value="manual_shipment">Kirim Reguler ({totalManualPureCount})</option>
                        <option value="manual_with_alter">Kirim + Alter ({totalManualWithAlterCount})</option>
                        <option value="alteration_repair">Alter/Repair ({totalArCount})</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Status Cetak
                      </label>
                      <select
                        value={filterPrintStatus}
                        onChange={(e) => onSetFilterPrintStatus(e.target.value as RekapPrintStatusFilter)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="all">Semua Cetak</option>
                        <option value="unprinted_label">Belum Label ({unprintedLabelCount})</option>
                        <option value="unprinted_picking">Belum Picking ({unprintedPickingCount})</option>
                        <option value="incomplete_print">Belum Lengkap 2</option>
                        <option value="complete_print">Lengkap 2 Cetak</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Kurir Spesifik
                      </label>
                      <select
                        value={filterJasaKirim}
                        onChange={(e) => onSetFilterJasaKirim(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="all">Semua Kurir</option>
                        {jasaKirimList.map((jk) => (
                          <option key={jk} value={jk}>
                            {jk}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Status Stok
                      </label>
                      <select
                        value={filterSoldStatus}
                        onChange={(e) => onSetFilterSoldStatus(e.target.value as RekapSoldStatusFilter)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="all">Semua Stok</option>
                        <option value="has_sold">Ada Item Sold Out</option>
                      </select>
                    </div>

                    {uniqueSeqDates.length > 0 && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Tgl Proses
                        </label>
                        <select
                          value={filterSeqDate}
                          onChange={(e) => onSetFilterSeqDate(e.target.value)}
                          className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold font-mono text-slate-800 dark:text-slate-100"
                        >
                          <option value="ALL">Semua Tanggal</option>
                          {uniqueSeqDates.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {uniqueBatches.length > 0 && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Batch Proses
                        </label>
                        <select
                          value={filterBatchId}
                          onChange={(e) => onSetFilterBatchId(e.target.value)}
                          className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold font-mono text-slate-800 dark:text-slate-100"
                        >
                          <option value="ALL">Semua Batch ({uniqueBatches.length})</option>
                          {uniqueBatches.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1 col-span-2">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Urutkan Daftar
                      </label>
                      <select
                        value={sortBy}
                        onChange={(e) => onSetSortBy(e.target.value as RekapSortBy)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="newest">Terbaru</option>
                        <option value="oldest">Terlama (FIFO)</option>
                        <option value="unprinted_first">Belum Cetak Dahulu</option>
                        <option value="courier_asc">Ekspedisi (A-Z)</option>
                        <option value="store_asc">Store (A-Z)</option>
                        <option value="customer_asc">Customer (A-Z)</option>
                        <option value="qty_desc">Qty Terbanyak</option>
                        <option value="target_alter_asc">Target Alterasi</option>
                      </select>
                    </div>
                  </div>

                  {/* Rentang Tanggal Order */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Rentang Tanggal Order
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={filterStartDate}
                        onChange={(e) => onSetFilterStartDate(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="date"
                        value={filterEndDate}
                        onChange={(e) => onSetFilterEndDate(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {/* Sticky Sheet Footer */}
                <div className="px-4 py-3 pb-[calc(0.85rem+env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0">
                  {hasAnyFilterOrSort && (
                    <button
                      type="button"
                      onClick={onResetAllFilters}
                      className="h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer shrink-0"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onToggleFilterExpanded}
                    className="flex-1 h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-xs"
                  >
                    Tampilkan {filteredOrdersCount.toLocaleString('id-ID')} Pesanan
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>

      {/* 5. MARKETPLACE-STYLE CONTEXTUAL BATCH ACTION BAR */}
      {((!isStoreUser && (stageTab === 'baru' || stageTab === 'diproses' || stageTab === 'menunggu_pickup' || selectedCount > 0)) ||
        (isStoreUser && selectedCount > 0)) &&
        filteredOrdersCount > 0 && (
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleSelectAllFiltered}
                className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 hover:text-indigo-600 cursor-pointer"
              >
                {isAllFilteredSelected ? (
                  <CheckSquare className="w-4 h-4 text-indigo-600" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                <span>
                  {selectedCount > 0 ? `${selectedCount} dipilih` : `Pilih Semua (${filteredOrdersCount})`}
                </span>
              </button>

              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={onUnselectAll}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white underline cursor-pointer"
                >
                  Batal Pilih
                </button>
              )}

              {stageTab === 'baru' && !isStoreUser && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden md:inline">
                  · Urutan: <b>Ekspedisi → Waktu Order → No. Pesanan</b> (mulai{' '}
                  <b className="font-mono text-indigo-600 dark:text-indigo-400">#{nextSeqEstimate}</b>)
                </span>
              )}

              {stageTab !== 'baru' && !isStoreUser && uniqueBatches.length > 0 && (
                <select
                  value={filterBatchId}
                  onChange={(e) => onSetFilterBatchId(e.target.value)}
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono"
                >
                  <option value="ALL">Semua Batch ({uniqueBatches.length})</option>
                  {uniqueBatches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Actions for Store User when rows selected */}
              {isStoreUser && selectedCount > 0 && (
                <button
                  type="button"
                  onClick={onBatchPrintSjStruk}
                  className="py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak SJ Struk ({selectedCount})</span>
                </button>
              )}

              {/* Actions for Admin / Gudang */}
              {!isStoreUser && (
                <>
                  {selectedCount > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={onBatchPrintSjStruk}
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                        title="Cetak Surat Jalan Struk Thermal Rangkap 2"
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        <span>SJ Struk ({selectedCount})</span>
                      </button>

                      {selectedAlterCount > 0 && (
                        <button
                          type="button"
                          onClick={onBatchPrintAlterSpk}
                          className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Scissors className="w-3.5 h-3.5 text-rose-500" />
                          <span>SPK ({selectedAlterCount})</span>
                        </button>
                      )}
                    </>
                  )}

                  {stageTab === 'baru' ? (
                    <>
                      <button
                        type="button"
                        onClick={onOpenProcessBatchModal}
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                        title="Buka modal Proses Batch & Lembar Ceklis Admin A4"
                      >
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        <span>Ceklis / Batch</span>
                      </button>

                      <button
                        type="button"
                        onClick={selectedCount > 0 ? onBatchPrintLabel : onQuickPrintMassLabel}
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                        title="Cetak Label Pengiriman A6 (tetap menandai Batch)"
                      >
                        <Printer className="w-3.5 h-3.5 text-slate-400" />
                        <span>Label A6 ({selectedCount > 0 ? selectedCount : filteredOrdersCount})</span>
                      </button>

                      <button
                        type="button"
                        onClick={selectedCount > 0 ? onBatchPrintPicking : onQuickPrintMassPicking}
                        className="py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        title="Cetak Picking List A4 & otomatis kirim Tugas Picking di App (anti kirim 2x)"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>
                          Cetak Picking A4 ({selectedCount > 0 ? selectedCount : filteredOrdersCount})
                        </span>
                      </button>
                    </>
                  ) : stageTab === 'menunggu_pickup' ? (
                    <>
                      {selectedCount > 0 && (
                        <button
                          type="button"
                          onClick={onBatchPrintLabel}
                          className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-slate-400" />
                          <span>Label A6 ({selectedCount})</span>
                        </button>
                      )}

                      {userIsAdmin && (
                        <button
                          type="button"
                          onClick={onOpenBulkResi}
                          className="py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                          title="Input atau scan nomor resi ekspedisi secara massal"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                          <span>Input Resi Massal</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={onOpenReprintChecklistModal}
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Ulang Ceklis</span>
                      </button>

                      <button
                        type="button"
                        onClick={onOpenReprintPickingSjModal}
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Ulang SJ Picking</span>
                      </button>

                      {userIsAdmin && (
                        <button
                          type="button"
                          onClick={selectedCount > 0 ? onBatchSendPickingWaGroup : onQuickSendPickingWaGroup}
                          disabled={isSendingPickingWa}
                          className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5 text-slate-400" />
                          <span>{isSendingPickingWa ? 'Mengirim...' : 'WA Grup'}</span>
                        </button>
                      )}

                      {selectedCount > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={onBatchPrintPicking}
                            className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                            title="Cetak Picking A4 pesanan terpilih (aman dari duplikat Tugas Picking)"
                          >
                            <Printer className="w-3.5 h-3.5 text-slate-400" />
                            <span>Picking A4 ({selectedCount})</span>
                          </button>

                          <button
                            type="button"
                            onClick={onBatchPrintLabel}
                            className="py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak Label A6 ({selectedCount})</span>
                          </button>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}
    </div>
  );
};
