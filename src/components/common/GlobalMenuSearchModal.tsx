import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Banknote,
  Barcode,
  BarChart3,
  BookOpen,
  Bot,
  Box,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CornerDownLeft,
  Factory,
  FileDown,
  FileSpreadsheet,
  FileText,
  Globe,
  HandHelping,
  History,
  Layers,
  LayoutGrid,
  MessageSquare,
  Package,
  PackageOpen,
  PackageX,
  Palette,
  Printer,
  QrCode,
  Radio,
  Receipt,
  RotateCcw,
  Scale,
  ScanBarcode,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  Truck,
  User,
  Users,
  Workflow,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { ActivePage, UserSession } from '../../types';
import {
  getAccessibleNavigationItems,
  getRecentNavigationIds,
  searchAccessibleNavigation,
  type WmsNavGroup,
  type WmsNavIconKey,
  type WmsSearchNavItem,
} from '../../utils/wmsNavigationSearch';

interface GlobalMenuSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: UserSession | null;
  activePage: ActivePage;
  onSelectItem: (item: WmsSearchNavItem) => void;
}

const ICON_MAP: Record<WmsNavIconKey, React.ComponentType<{ className?: string }>> = {
  dashboard: BarChart3,
  chat: MessageSquare,
  agenda: Calendar,
  pesanan: Package,
  store: Store,
  shopee: ShoppingBag,
  tiktok: ShoppingBag,
  website: Globe,
  iglive: Radio,
  woocommerce: ShoppingCart,
  resolusi: ShieldAlert,
  retur: RotateCcw,
  refund: Banknote,
  gagal: PackageX,
  jne: Receipt,
  balancing: Scale,
  produksi: Factory,
  hitung_ulang: Scale,
  trello: LayoutGrid,
  loading_dock: Truck,
  picking: ClipboardList,
  packing: PackageOpen,
  handover: ScanBarcode,
  inventory: Layers,
  capacity: LayoutGrid,
  visual_3d: Box,
  relokasi: ArrowRightLeft,
  putaway: ClipboardList,
  scanner: ScanBarcode,
  logs: History,
  anomali: ShieldAlert,
  import: FileSpreadsheet,
  export: FileDown,
  purge: Trash2,
  katalog: BookOpen,
  qc: Wrench,
  peminjaman: HandHelping,
  label: Printer,
  qr: QrCode,
  barcode: Barcode,
  csv: FileText,
  karyawan: Users,
  presensi: Clock,
  roster: Calendar,
  lembur_cuti: Zap,
  approval: ClipboardCheck,
  hr_rekap: BarChart3,
  settings: Settings,
  opname: ClipboardCheck,
  ai: Bot,
  profile: User,
  theme: Palette,
  update: Smartphone,
  sop: Workflow,
};

const GROUP_META: Record<
  WmsNavGroup,
  { label: string; badge: string; toneClass: string }
> = {
  halaman: {
    label: 'Halaman Utama',
    badge: 'Halaman',
    toneClass:
      'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-800/60',
  },
  subtab: {
    label: 'Sub-Tab & Kanal',
    badge: 'Sub-Tab',
    toneClass:
      'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200/70 dark:border-sky-800/60',
  },
  fitur: {
    label: 'Fitur & Alat Kerja',
    badge: 'Fitur',
    toneClass:
      'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-800/60',
  },
  hr: {
    label: 'Karyawan & HR',
    badge: 'HR',
    toneClass:
      'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 border-violet-200/70 dark:border-violet-800/60',
  },
};

export const GlobalMenuSearchModal: React.FC<GlobalMenuSearchModalProps> = ({
  isOpen,
  onClose,
  session,
  activePage,
  onSelectItem,
}) => {
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<'all' | WmsNavGroup>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const accessibleItems = useMemo(
    () => getAccessibleNavigationItems(session),
    [session]
  );

  const accessibleMap = useMemo(() => {
    const map = new Map<string, WmsSearchNavItem>();
    for (const item of accessibleItems) {
      map.set(item.id, item);
    }
    return map;
  }, [accessibleItems]);

  const availableGroups = useMemo(() => {
    const present = new Set<WmsNavGroup>();
    for (const item of accessibleItems) {
      present.add(item.group);
    }
    return (['halaman', 'subtab', 'fitur', 'hr'] as WmsNavGroup[]).filter((g) =>
      present.has(g)
    );
  }, [accessibleItems]);

  const recentItems = useMemo(() => {
    if (!session?.username || !isOpen) return [];
    const ids = getRecentNavigationIds(session.username);
    const list: WmsSearchNavItem[] = [];
    for (const id of ids) {
      const hit = accessibleMap.get(id);
      if (hit) list.push(hit);
    }
    return list;
  }, [session?.username, isOpen, accessibleMap]);

  const isSearching = query.trim().length > 0;

  const displayedItems = useMemo(() => {
    const base = isSearching
      ? searchAccessibleNavigation(session, query)
      : accessibleItems;

    if (activeGroup === 'all') return base;
    return base.filter((it) => it.group === activeGroup);
  }, [isSearching, session, query, accessibleItems, activeGroup]);

  // Flat list untuk keyboard navigation (Termasuk "Terakhir Dibuka" saat query kosong & filter "Semua")
  const combinedNavigableList = useMemo(() => {
    if (!isSearching && activeGroup === 'all' && recentItems.length > 0) {
      const recentIds = new Set(recentItems.map((r) => r.id));
      const rest = displayedItems.filter((it) => !recentIds.has(it.id));
      return [...recentItems, ...rest];
    }
    return displayedItems;
  }, [isSearching, activeGroup, recentItems, displayedItems]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveGroup('all');
      setSelectedIndex(0);
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, activeGroup]);

  useEffect(() => {
    const activeEl = rowRefs.current[selectedIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen || !session) return null;

  const handleSelect = (item: WmsSearchNavItem) => {
    onClose();
    onSelectItem(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (combinedNavigableList.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % combinedNavigableList.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        prev <= 0 ? combinedNavigableList.length - 1 : prev - 1
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = combinedNavigableList[selectedIndex];
      if (target) handleSelect(target);
    }
  };

  let flatCursor = 0;

  const renderRow = (item: WmsSearchNavItem, indexInFlat: number) => {
    const Icon = ICON_MAP[item.iconKey] || Layers;
    const isSelected = indexInFlat === selectedIndex;
    const isCurrentPage =
      item.group === 'halaman' && item.matchPage && item.matchPage === activePage;
    const gMeta = GROUP_META[item.group];

    return (
      <button
        key={`${item.id}-${indexInFlat}`}
        ref={(el) => {
          rowRefs.current[indexInFlat] = el;
        }}
        type="button"
        onMouseEnter={() => setSelectedIndex(indexInFlat)}
        onClick={() => handleSelect(item)}
        className={`w-full min-h-[48px] px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
          isSelected
            ? 'bg-indigo-50/95 dark:bg-indigo-950/60 ring-1 ring-indigo-300 dark:ring-indigo-700'
            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isSelected
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700'
            }`}
          >
            <Icon className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
                {item.title}
              </span>
              {item.parentLabel && (
                <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 truncate">
                  · {item.parentLabel}
                </span>
              )}
              {isCurrentPage && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                  Sedang dibuka
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {item.subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`hidden sm:inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border ${gMeta.toneClass}`}
          >
            {gMeta.badge}
          </span>
          {isSelected ? (
            <CornerDownLeft className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
          )}
        </div>
      </button>
    );
  };

  const recentSet = new Set(recentItems.map((r) => r.id));
  const showRecentsSection = !isSearching && activeGroup === 'all' && recentItems.length > 0;
  const mainList = showRecentsSection
    ? displayedItems.filter((it) => !recentSet.has(it.id))
    : displayedItems;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-start justify-center p-3 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-16 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150 print:hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cari Menu, Halaman & Fitur WMS"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-[#0f172a] rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] sm:max-h-[78vh]"
      >
        {/* Top Search Input */}
        <div className="flex items-center gap-2.5 px-3.5 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
          <Search className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Cari menu, halaman, atau fitur... (cth: cek sj, retur, barcode, lembur)"
            className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Hapus kata kunci"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian menu"
            className="w-10 h-10 sm:w-8 sm:h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-3.5 sm:px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setActiveGroup('all')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              activeGroup === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            Semua ({isSearching ? searchAccessibleNavigation(session, query).length : accessibleItems.length})
          </button>
          {availableGroups.map((group) => {
            const count = (
              isSearching ? searchAccessibleNavigation(session, query) : accessibleItems
            ).filter((i) => i.group === group).length;
            const active = activeGroup === group;
            return (
              <button
                key={group}
                type="button"
                onClick={() => setActiveGroup(group)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {GROUP_META[group].badge} ({count})
              </button>
            );
          })}
        </div>

        {/* Results Scroll Area */}
        <div className="flex-1 overflow-y-auto p-2 sm:p-3 space-y-3 overscroll-contain">
          {combinedNavigableList.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <Search className="w-5 h-5" />
              </div>
              <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
                Menu atau fitur &ldquo;{query}&rdquo; tidak ditemukan
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Coba kata lain seperti &ldquo;cek sj&rdquo;, &ldquo;retur&rdquo;, &ldquo;barcode&rdquo;, atau &ldquo;stok&rdquo;. Pencarian ini khusus menu &amp; fitur sesuai akses role Anda (bukan cari produk).
              </p>
            </div>
          ) : (
            <>
              {showRecentsSection && (
                <div className="space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 text-indigo-500" />
                    <span>Terakhir Dibuka</span>
                  </div>
                  <div className="space-y-0.5">
                    {recentItems.map((item) => {
                      const idx = flatCursor++;
                      return renderRow(item, idx);
                    })}
                  </div>
                </div>
              )}

              {mainList.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {isSearching
                      ? `Hasil Pencarian (${mainList.length})`
                      : activeGroup === 'all'
                      ? 'Semua Menu & Fitur Tersedia'
                      : GROUP_META[activeGroup].label}
                  </div>
                  <div className="space-y-0.5">
                    {mainList.map((item) => {
                      const idx = flatCursor++;
                      return renderRow(item, idx);
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Info */}
        <div className="px-3.5 sm:px-4 py-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/70 flex items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
            <span className="truncate">
              Menampilkan menu &amp; fitur sesuai akses{' '}
              <strong className="text-slate-700 dark:text-slate-200">{session.role}</strong> · Bukan pencarian produk
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-2 shrink-0 text-[10px]">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">
                ↑↓
              </kbd>{' '}
              Pilih
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">
                Enter
              </kbd>{' '}
              Buka
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">
                Esc
              </kbd>{' '}
              Tutup
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
