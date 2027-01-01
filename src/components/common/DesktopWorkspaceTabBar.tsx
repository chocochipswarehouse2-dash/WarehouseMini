import React, { useState, useRef, useEffect } from 'react';
import {
  BarChart3,
  MessageSquare,
  Calendar,
  Package,
  ShieldAlert,
  Receipt,
  Factory,
  LayoutGrid,
  Truck,
  Layers,
  BookOpen,
  ClipboardCheck,
  FileText,
  Printer,
  Users,
  Clock,
  Zap,
  Map,
  Database,
  Settings,
  X,
  PanelRightOpen,
  PanelRightClose,
  Plus,
  Sparkles,
  Maximize2,
  Minimize2,
  Search,
  Scale,
  Workflow,
  History,
  Sun,
  Moon,
  Palette,
} from 'lucide-react';
import { ActivePage, UserSession } from '../../types';
import { canAccessPage } from '../../services/permissions';
import { NotificationHubButton } from './NotificationHubModal';

export interface WorkspacePageMeta {
  id: ActivePage;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeColor?: string;
  pickerHidden?: boolean;
}

export const WORKSPACE_PAGE_META: Record<string, WorkspacePageMeta> = {
  dashboard: { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: BarChart3 },
  live_chat: { id: 'live_chat', label: 'Live Chat Tim', shortLabel: 'Live Chat', icon: MessageSquare },
  agenda: { id: 'agenda', label: 'Agenda & Project', shortLabel: 'Agenda', icon: Calendar },
  pesanan_saya: { id: 'pesanan_saya', label: 'Pesanan Saya', shortLabel: 'Pesanan', icon: Package },
  manual_shipment: { id: 'manual_shipment', label: 'Pesanan Saya', shortLabel: 'Pesanan', icon: Package, pickerHidden: true },
  pusat_resolusi: { id: 'pusat_resolusi', label: 'Pusat Resolusi', shortLabel: 'Resolusi', icon: ShieldAlert },
  rekap_tagihan_jne: { id: 'rekap_tagihan_jne', label: 'Tagihan', shortLabel: 'Tagihan', icon: Receipt },
  balancing_analytics: { id: 'balancing_analytics', label: 'Analisa & Balancing', shortLabel: 'Balancing', icon: Scale },
  produksi: { id: 'produksi', label: 'Produksi', shortLabel: 'Produksi', icon: Factory },
  trello_up: { id: 'trello_up', label: 'Koleksi UP (Trello)', shortLabel: 'Trello UP', icon: LayoutGrid },
  loading_dock: { id: 'loading_dock', label: 'Loading Dock & Picking', shortLabel: 'Loading Dock', icon: Truck },
  picking_tasks: { id: 'picking_tasks', label: 'Tugas Picking', shortLabel: 'Picking', icon: Truck, pickerHidden: true },
  penerimaan_barang: { id: 'penerimaan_barang', label: 'Penerimaan Barang', shortLabel: 'Penerimaan', icon: Truck, pickerHidden: true },
  penerimaan: { id: 'penerimaan', label: 'Penerimaan Produksi', shortLabel: 'Penerimaan', icon: Truck, pickerHidden: true },
  pengiriman: { id: 'pengiriman', label: 'Pengiriman Barang', shortLabel: 'Pengiriman', icon: Truck, pickerHidden: true },
  inventory: { id: 'inventory', label: 'Inventory', shortLabel: 'Inventory', icon: Layers },
  operasi_stok: { id: 'operasi_stok', label: 'Scanner & Log Stok', shortLabel: 'Scanner', icon: Layers, pickerHidden: true },
  scanner: { id: 'scanner', label: 'Scanner Barcode', shortLabel: 'Scanner', icon: Layers, pickerHidden: true },
  mutasi_log: { id: 'mutasi_log', label: 'Mutasi & Log Stok', shortLabel: 'Mutasi Log', icon: Layers, pickerHidden: true },
  stock_opname: { id: 'stock_opname', label: 'Stock Opname', shortLabel: 'Stock Opname', icon: Layers, pickerHidden: true },
  katalog_produk: { id: 'katalog_produk', label: 'Katalog Produk', shortLabel: 'Katalog', icon: BookOpen },
  perbaikan: { id: 'perbaikan', label: 'Laporan QC & Perbaikan', shortLabel: 'Laporan QC', icon: ClipboardCheck },
  peminjaman: { id: 'peminjaman', label: 'Peminjaman (SPS)', shortLabel: 'Peminjaman', icon: FileText },
  cetak_label: { id: 'cetak_label', label: 'Cetak Label & Barcode', shortLabel: 'Cetak Label', icon: Printer },
  cetak_barcode: { id: 'cetak_barcode', label: 'Cetak Barcode Produk', shortLabel: 'Cetak Barcode', icon: Printer, pickerHidden: true },
  csv_barcode: { id: 'csv_barcode', label: 'CSV Barcode (DealPOS)', shortLabel: 'CSV Barcode', icon: FileText },
  csv_distribusi: { id: 'csv_distribusi', label: 'CSV Distribusi (Excel)', shortLabel: 'CSV Distribusi', icon: FileText },
  karyawan: { id: 'karyawan', label: 'Data Karyawan', shortLabel: 'Karyawan', icon: Users, pickerHidden: true },
  presensi: { id: 'presensi', label: 'Presensi & Jadwal Roster', shortLabel: 'Presensi & Roster', icon: Clock },
  roster_shift: { id: 'roster_shift', label: 'Jadwal Roster Tim', shortLabel: 'Roster Shift', icon: Calendar, pickerHidden: true },
  lembur_cuti: { id: 'lembur_cuti', label: 'Lembur & Cuti', shortLabel: 'Lembur & Cuti', icon: Zap },
  hr_approval: { id: 'hr_approval', label: 'Approval HR', shortLabel: 'Approval HR', icon: ClipboardCheck, pickerHidden: true },
  hr_rekap: { id: 'hr_rekap', label: 'Karyawan, Rekap & Gaji', shortLabel: 'Karyawan & Gaji', icon: BarChart3 },
  roadmap: { id: 'roadmap', label: 'Roadmap Sistem', shortLabel: 'Roadmap', icon: Map },
  sop_workflow: { id: 'sop_workflow', label: 'SOP & Alur Kerja', shortLabel: 'SOP', icon: Workflow },
  log_aktivitas: { id: 'log_aktivitas', label: 'Log Aktivitas', shortLabel: 'Log Aktivitas', icon: History },
  supabase_migration: { id: 'supabase_migration', label: 'Migrasi Database', shortLabel: 'Migrasi DB', icon: Database, pickerHidden: true },
  packing: { id: 'packing', label: 'Packing & Scan Paket', shortLabel: 'Packing', icon: Package },
  pengaturan_sistem: { id: 'pengaturan_sistem', label: 'Pengaturan Sistem', shortLabel: 'Pengaturan', icon: Settings },
};

export function getWorkspacePageMeta(page: ActivePage): WorkspacePageMeta {
  return (
    WORKSPACE_PAGE_META[page] || {
      id: page,
      label: page.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      shortLabel: page.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      icon: Layers,
    }
  );
}

interface DesktopWorkspaceTabBarProps {
  session: UserSession | null;
  activePage: ActivePage;
  openTabs: ActivePage[];
  companionPage: ActivePage | null;
  onSelectTab: (page: ActivePage) => void;
  onCloseTab: (page: ActivePage) => void;
  onOpenCompanion: (page: ActivePage | null) => void;
  onOpenMenuSearch?: () => void;
  onOpenAiModal?: () => void;
  onOpenNotificationHub?: () => void;
  onOpenActivityDrawer?: () => void;
  activityDrawerTitle?: string;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onOpenThemePicker?: () => void;
  maxKeepAliveTabs: number;
}

export const DesktopWorkspaceTabBar: React.FC<DesktopWorkspaceTabBarProps> = ({
  session,
  activePage,
  openTabs,
  companionPage,
  onSelectTab,
  onCloseTab,
  onOpenCompanion,
  onOpenMenuSearch,
  onOpenAiModal,
  onOpenNotificationHub,
  onOpenActivityDrawer,
  activityDrawerTitle,
  darkMode = false,
  onToggleDarkMode,
  onOpenThemePicker,
  maxKeepAliveTabs,
}) => {
  const [openPicker, setOpenPicker] = useState<'tab' | 'companion' | null>(null);
  const tabDropdownRef = useRef<HTMLDivElement>(null);
  const companionDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openPicker) return;
    const handleClickOutside = (ev: MouseEvent) => {
      const target = ev.target as Node;
      const inTab = tabDropdownRef.current?.contains(target);
      const inCompanion = companionDropdownRef.current?.contains(target);
      if (!inTab && !inCompanion) {
        setOpenPicker(null);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpenPicker(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPicker]);

  if (!session) return null;

  const allowedPages = Object.values(WORKSPACE_PAGE_META).filter(
    (meta) => !meta.pickerHidden && canAccessPage(session, meta.id)
  );
  const visibleTabs = openTabs.filter((tabPage) => canAccessPage(session, tabPage));

  const renderPickerList = (mode: 'tab' | 'companion') => (
    <div
      className={`absolute top-full mt-1.5 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-2 z-50 ${
        mode === 'companion' ? 'right-0' : 'left-0'
      }`}
    >
      <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 dark:border-slate-800 mb-1.5 gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 truncate">
            {mode === 'companion' ? 'Pilih Halaman untuk Disandingkan' : 'Buka Tab Baru'}
          </span>
          {mode === 'tab' && (
            <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
              {visibleTabs.length}/{maxKeepAliveTabs}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpenPicker(null)}
          aria-label="Tutup daftar halaman"
          className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      {mode === 'tab' && visibleTabs.length >= maxKeepAliveTabs && (
        <p className="px-2 pb-1.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
          Kuota tab aktif penuh — membuka halaman baru akan menggantikan tab lama.
        </p>
      )}
      <div className="max-h-64 overflow-y-auto space-y-0.5 pr-1">
        {allowedPages
          .filter((p) => (mode === 'companion' ? p.id !== activePage : true))
          .map((meta) => {
            const Icon = meta.icon;
            const isAlreadyOpen = openTabs.includes(meta.id);
            const isCurrent = meta.id === activePage;
            return (
              <button
                key={meta.id}
                type="button"
                onClick={() => {
                  setOpenPicker(null);
                  if (mode === 'companion') {
                    onOpenCompanion(meta.id);
                  } else {
                    onSelectTab(meta.id);
                  }
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span className="truncate">{meta.label}</span>
                </div>
                {isAlreadyOpen && (
                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 shrink-0">
                    Aktif
                  </span>
                )}
              </button>
            );
          })}
      </div>
    </div>
  );

  return (
    <div
      data-wms-sticky-topbar="true"
      className="hidden lg:flex items-center justify-between gap-3 h-11 px-3 xl:px-4 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border-b border-slate-200/85 dark:border-slate-800 sticky top-0 z-30 print:hidden select-none"
    >
      {/* Left: Flat Architectural Workspace Tab Strip + New Tab Trigger */}
      <div className="flex items-center gap-1 min-w-0 flex-1 h-full">
        <div
          className="flex items-center gap-0.5 overflow-x-auto no-scrollbar min-w-0 h-full"
        >
          {visibleTabs.map((tabPage) => {
            const meta = getWorkspacePageMeta(tabPage);
            const Icon = meta.icon;
            const isActive = tabPage === activePage;
            const isCompanion = tabPage === companionPage;

            return (
              <div
                key={tabPage}
                className={`group relative flex items-center gap-1.5 h-full px-2.5 text-xs transition-colors whitespace-nowrap ${
                  isActive
                    ? 'font-semibold text-slate-900 dark:text-white bg-slate-50/70 dark:bg-slate-800/40 shrink-0 min-w-[88px] max-w-[172px] after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-indigo-600 dark:after:bg-indigo-400'
                    : isCompanion
                    ? 'font-medium text-indigo-600 dark:text-indigo-400 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 shrink min-w-[78px] max-w-[152px]'
                    : 'font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 shrink min-w-[78px] max-w-[152px]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(tabPage)}
                  className="flex items-center gap-1.5 h-full cursor-pointer min-w-0 flex-1"
                  title={
                    isCompanion
                      ? `${meta.label} (sedang tampil di Panel Samping)`
                      : `Buka tab ${meta.label}`
                  }
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                      isActive
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : isCompanion
                        ? 'text-indigo-500 dark:text-indigo-400'
                        : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                    }`}
                  />
                  <span className="truncate">{meta.shortLabel}</span>
                </button>

                {/* Close Tab Button (if more than 1 tab open) */}
                {visibleTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tabPage);
                    }}
                    className={`p-0.5 rounded transition-opacity cursor-pointer shrink-0 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 hover:text-slate-900 dark:hover:text-white ${
                      isActive
                        ? 'opacity-60 hover:opacity-100 text-slate-500 dark:text-slate-300'
                        : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-400'
                    }`}
                    title={`Tutup tab ${meta.shortLabel}`}
                    aria-label={`Tutup tab ${meta.shortLabel}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Anchored outside overflow-x-auto so dropdown never clips horizontally or vertically */}
        <div className="relative shrink-0 flex items-center pl-1" ref={tabDropdownRef}>
          <button
            type="button"
            onClick={() => setOpenPicker((prev) => (prev === 'tab' ? null : 'tab'))}
            className="flex items-center justify-center w-7 h-7 rounded-md text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={`Buka Tab Baru (${visibleTabs.length}/${maxKeepAliveTabs})`}
            aria-label="Buka Tab Baru"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
          </button>

          {openPicker === 'tab' && renderPickerList('tab')}
        </div>
      </div>

      {/* Right: Quiet Enterprise Utility Controls */}
      <div className="flex items-center gap-1 shrink-0">
        {onOpenMenuSearch && (
          <button
            type="button"
            onClick={onOpenMenuSearch}
            className="flex items-center justify-center xl:justify-between gap-2 h-7 w-8 xl:w-52 px-0 xl:px-2.5 rounded-md text-xs bg-slate-100/80 hover:bg-slate-200/70 dark:bg-slate-800/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700/70 transition-colors cursor-pointer whitespace-nowrap mr-0.5"
            title="Cari Menu, Halaman & Fitur (Ctrl+K)"
            aria-label="Cari Menu"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="hidden xl:inline truncate">Cari...</span>
            </span>
            <kbd className="hidden xl:inline-block px-1 py-0.5 text-[10px] leading-none font-mono text-slate-400 dark:text-slate-500 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 rounded">
              Ctrl K
            </kbd>
          </button>
        )}

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" aria-hidden="true" />

        {onToggleDarkMode && (
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            title={darkMode ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
            aria-label={darkMode ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
          >
            {darkMode ? (
              <Sun className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
        )}

        {onOpenThemePicker && (
          <button
            type="button"
            onClick={onOpenThemePicker}
            className="flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            title="Tema, Warna & Efek Musiman"
            aria-label="Pengaturan Tampilan dan Tema"
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}

        {onOpenActivityDrawer && (
          <button
            type="button"
            onClick={onOpenActivityDrawer}
            className="flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            title={activityDrawerTitle || 'Riwayat Aktivitas Halaman Ini'}
            aria-label="Buka Riwayat Aktivitas"
          >
            <History className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}

        {onOpenNotificationHub && (
          <NotificationHubButton
            onClick={onOpenNotificationHub}
            username={session?.username}
            variant="topbar"
          />
        )}

        {onOpenAiModal && (
          <button
            type="button"
            onClick={onOpenAiModal}
            className="flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap ml-0.5"
            title="Buka Asisten AI Pintar WMS"
            aria-label="Asisten AI"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="hidden xl:inline">AI</span>
          </button>
        )}

        {companionPage ? (
          <button
            type="button"
            onClick={() => onOpenCompanion(null)}
            className="flex items-center gap-1.5 h-7 px-2 rounded-md text-xs font-medium bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer whitespace-nowrap"
            title={`Tutup Panel Samping (${getWorkspacePageMeta(companionPage).shortLabel})`}
            aria-label={`Tutup Panel Samping ${getWorkspacePageMeta(companionPage).shortLabel}`}
          >
            <PanelRightClose className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline max-w-[96px] truncate">{getWorkspacePageMeta(companionPage).shortLabel}</span>
          </button>
        ) : (
          <div className="relative shrink-0" ref={companionDropdownRef}>
            <button
              type="button"
              onClick={() => setOpenPicker((prev) => (prev === 'companion' ? null : 'companion'))}
              className="flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Buka Panel Samping (Split View)"
              aria-label="Buka Panel Samping"
            >
              <PanelRightOpen className="w-3.5 h-3.5 shrink-0" />
            </button>

            {openPicker === 'companion' && renderPickerList('companion')}
          </div>
        )}
      </div>
    </div>
  );
};

interface DesktopCompanionDrawerProps {
  companionPage: ActivePage | null;
  activePage: ActivePage;
  onClose: () => void;
  onSwapWithMain: (companionPage: ActivePage) => void;
  isDockedSplit?: boolean;
  onToggleDockedSplit?: () => void;
  splitRatio?: number;
  onSetSplitRatio?: (ratio: number) => void;
  isResizing?: boolean;
  children: React.ReactNode;
}

export const DesktopCompanionDrawer: React.FC<DesktopCompanionDrawerProps> = ({
  companionPage,
  activePage,
  onClose,
  onSwapWithMain,
  isDockedSplit: controlledDockedSplit,
  onToggleDockedSplit,
  splitRatio = 50,
  onSetSplitRatio,
  isResizing = false,
  children,
}) => {
  const [drawerWidth, setDrawerWidth] = useState<'normal' | 'wide' | 'half'>('half');
  const [internalDockedSplit, setInternalDockedSplit] = useState<boolean>(true);
  const isDockedSplit =
    typeof controlledDockedSplit === 'boolean' ? controlledDockedSplit : internalDockedSplit;
  const handleToggleDocked = onToggleDockedSplit || (() => setInternalDockedSplit((prev) => !prev));

  if (!companionPage) return null;

  const companionMeta = getWorkspacePageMeta(companionPage);
  const mainMeta = getWorkspacePageMeta(activePage);
  const CompanionIcon = companionMeta.icon;

  const clampedMainRatio = Math.max(30, Math.min(70, Math.round(splitRatio)));
  const companionWidthPct = 100 - clampedMainRatio;

  const floatingWidthClass =
    drawerWidth === 'wide'
      ? 'w-[62vw] max-w-[1200px]'
      : drawerWidth === 'half'
      ? 'w-[48vw] max-w-[960px]'
      : 'w-[40vw] max-w-[760px]';

  const presetOptions = [
    { label: '40/60', mainRatio: 40 },
    { label: '50/50', mainRatio: 50 },
    { label: '60/40', mainRatio: 60 },
  ];

  return (
    <aside
      aria-label={`Panel Pendamping ${companionMeta.label}`}
      style={isDockedSplit ? { width: `${companionWidthPct}%` } : undefined}
      className={`wms-split-pane hidden lg:flex flex-col ${
        isDockedSplit
          ? 'min-w-[360px] max-w-[70%] h-full shrink-0 border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 z-20 shadow-lg'
          : `fixed top-[44px] right-0 bottom-0 ${floatingWidthClass} z-40 border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-2xl`
      } ${isResizing ? '' : 'transition-[width] duration-150'} print:hidden`}
    >
      {/* Top Header of Companion Panel */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
            <CompanionIcon className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                {companionMeta.label}
              </span>
              <span className="hidden xl:inline-block px-1.5 py-0.2 rounded text-[9px] font-extrabold uppercase bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 shrink-0">
                Pendamping
              </span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
              Berdampingan dengan {mainMeta.shortLabel}
            </p>
          </div>
        </div>

        {/* Controls: Preset Lebar / Mode (Berdampingan vs Mengambang), Tukar, Tutup */}
        <div className="flex items-center gap-1 shrink-0">
          {isDockedSplit && onSetSplitRatio ? (
            <div
              className="hidden xl:inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
              role="group"
              aria-label="Rasio lebar panel"
            >
              {presetOptions.map((opt) => {
                const isActive = Math.abs(clampedMainRatio - opt.mainRatio) <= 2;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onSetSplitRatio(opt.mainRatio)}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono tabular-nums transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title={`Atur rasio panel kiri/kanan ${opt.label}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                setDrawerWidth((prev) =>
                  prev === 'normal' ? 'half' : prev === 'half' ? 'wide' : 'normal'
                )
              }
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 cursor-pointer"
              title="Ubah lebar Panel Samping (40% / 48% / 62%)"
            >
              {drawerWidth === 'wide' ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleDocked}
            className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 cursor-pointer whitespace-nowrap"
            title={
              isDockedSplit
                ? 'Saat ini: Mode Berdampingan (Tidak menutupi halaman kiri). Klik untuk ubah ke Mode Mengambang (Slide-Over).'
                : 'Saat ini: Mode Mengambang di atas halaman. Klik untuk ubah ke Mode Berdampingan.'
            }
          >
            {isDockedSplit ? '◫ Berdampingan' : '❐ Mengambang'}
          </button>

          <button
            type="button"
            onClick={() => onSwapWithMain(companionPage)}
            className="px-2 py-1 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-600 border border-slate-200 dark:border-slate-700 cursor-pointer whitespace-nowrap"
            title={`Jadikan ${companionMeta.shortLabel} sebagai layar utama di kiri dan pindahkan ${mainMeta.shortLabel} ke kanan`}
          >
            ⇄ Tukar
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200/60 dark:border-rose-800/60 cursor-pointer"
            title="Tutup Panel Pendamping"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body of Companion Panel */}
      <div
        data-wms-scroll-pane={companionPage === 'live_chat' ? undefined : 'true'}
        className={
          companionPage === 'live_chat'
            ? 'flex-1 flex flex-col min-h-0 overflow-hidden p-0'
            : 'flex-1 overflow-y-auto overflow-x-clip p-2'
        }
      >
        <div
          key={companionPage}
          className={
            companionPage === 'live_chat'
              ? 'flex-1 flex flex-col min-h-0 h-full w-full wms-page-enter'
              : 'w-full wms-page-enter'
          }
        >
          {children}
        </div>
      </div>
    </aside>
  );
};
