import React, { useState, useEffect } from 'react';
import {
  RefreshCcw,
  Banknote,
  PackageX,
  MessageSquareWarning,
  Star,
} from 'lucide-react';
import { UserSession, ProductItem } from '../../types';
import { hasPermission, isSuperadmin } from '../../services/permissions';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { getSavedModuleSubTab, saveModuleSubTab } from '../../utils/workspaceState';
import ReturBarangTab from './ReturBarangTab';
import { OnlineReturnsTab } from './OnlineReturns/OnlineReturnsTab';

interface TabItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  permissionKey: string;
  isComingSoon?: boolean;
}

const tabs: TabItem[] = [
  { id: 'retur', label: 'Retur Barang', shortLabel: 'Retur', icon: RefreshCcw, color: 'bg-indigo-600 shadow-indigo-600/25 ring-indigo-500/50', permissionKey: 'tab_ops_resolusi_retur' },
  { id: 'refund', label: 'Pengembalian Dana', shortLabel: 'Refund', icon: Banknote, color: 'bg-amber-600 shadow-amber-600/25 ring-amber-500/50', permissionKey: 'tab_ops_resolusi_refund' },
  { id: 'gagal_kirim', label: 'Pengiriman Gagal', shortLabel: 'Gagal Kirim', icon: PackageX, color: 'bg-rose-600 shadow-rose-600/25 ring-rose-500/50', permissionKey: 'tab_ops_resolusi_gagal' },
  { id: 'komplain', label: 'Komplain Customer', shortLabel: 'Komplain', icon: MessageSquareWarning, color: 'bg-slate-800 shadow-slate-800/25 ring-slate-600/50', permissionKey: 'tab_ops_resolusi_komplain', isComingSoon: true },
  { id: 'rating', label: 'Report Rating', shortLabel: 'Rating', icon: Star, color: 'bg-amber-500 shadow-amber-500/25 ring-amber-400/50', permissionKey: 'tab_ops_resolusi_rating', isComingSoon: true },
];

interface PusatResolusiViewProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onNotify?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export default function PusatResolusiView({
  session = null,
  productCatalog = [],
  onNotify = () => {},
}: PusatResolusiViewProps) {
  const userIsAdmin = isSuperadmin(session);
  const hasAnyGranularTabPerm = Boolean(
    session && tabs.some((t) => hasPermission(session, t.permissionKey))
  );
  const visibleTabs = tabs.filter(
    (t) =>
      !session ||
      userIsAdmin ||
      hasPermission(session, t.permissionKey) ||
      (hasPermission(session, 'menu_ops_resolusi') && !hasAnyGranularTabPerm)
  );
  const activeTabPool = visibleTabs.length > 0 ? visibleTabs : tabs;

  const [activeTab, setActiveTab] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      ((window as any).__wms_pending_retur_target || (window as any).__wms_pending_retur_rekap_target)
    ) {
      return 'retur';
    }
    const saved = getSavedModuleSubTab(
      'pusat_resolusi',
      activeTabPool.map((t) => t.id),
      session?.username
    );
    return saved || activeTabPool[0].id;
  });

  useEffect(() => {
    saveModuleSubTab('pusat_resolusi', activeTab, session?.username);
  }, [activeTab, session?.username]);

  useEffect(() => {
    if (activeTabPool.length > 0 && !activeTabPool.some((t) => t.id === activeTab)) {
      setActiveTab(activeTabPool[0].id);
    }
  }, [activeTabPool, activeTab]);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      ((window as any).__wms_pending_retur_target || (window as any).__wms_pending_retur_rekap_target)
    ) {
      setActiveTab('retur');
    }
    const handleOpenResolusi = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab && activeTabPool.some((t) => t.id === detail.tab)) {
        setActiveTab(detail.tab);
      } else {
        setActiveTab(activeTabPool[0].id);
      }
    };
    window.addEventListener('wms_open_resolusi_tab', handleOpenResolusi);
    return () => window.removeEventListener('wms_open_resolusi_tab', handleOpenResolusi);
  }, []);

  const currentTabMeta = activeTabPool.find((t) => t.id === activeTab) || tabs.find((t) => t.id === activeTab);

  return (
    <div className="flex flex-col space-y-2 sm:space-y-3 pb-2 sm:pb-3 print:p-0 print:m-0 print:bg-white print:space-y-0">
      {/* Liquid Glass Sliding Pill & Mobile Expanding Tabs — Seragam Pesanan Saya */}
      <div className="shrink-0 print:hidden">
        <MobileExpandingTabs
          ariaLabel="Modul Pusat Resolusi"
          variant="pill"
          activeId={activeTab}
          onChange={(id) => setActiveTab(id)}
          items={activeTabPool.map((tab) => ({
            id: tab.id,
            label: tab.label,
            shortLabel: tab.shortLabel,
            icon: tab.icon,
            activePillClassName: tab.color,
            activeTextClassName: 'text-white',
            buttonId: `tab-resolusi-${tab.id}`,
            isComingSoon: tab.isComingSoon,
          }))}
        />
      </div>

      {/* Content Area — Tanpa nested overflow-auto agar StickyTableScrollContainer bekerja */}
      <div className="w-full print:overflow-visible print:p-0">
        <div className={activeTab === 'retur' ? 'block w-full' : 'hidden print:hidden'} aria-hidden={activeTab !== 'retur'}>
          <ReturBarangTab
            session={session}
            productCatalog={productCatalog}
            onNotify={onNotify}
          />
        </div>

        {activeTab === 'refund' && (
          <OnlineReturnsTab
            mode="refund"
            session={session}
            productCatalog={productCatalog}
            onNotify={onNotify}
            onSwitchMode={(m) => setActiveTab(m === 'failed_delivery' ? 'gagal_kirim' : 'refund')}
          />
        )}

        {activeTab === 'gagal_kirim' && (
          <OnlineReturnsTab
            mode="failed_delivery"
            session={session}
            productCatalog={productCatalog}
            onNotify={onNotify}
            onSwitchMode={(m) => setActiveTab(m === 'failed_delivery' ? 'gagal_kirim' : 'refund')}
          />
        )}

        {(activeTab === 'komplain' || activeTab === 'rating') && (
          <div className="max-w-2xl mx-auto py-8 px-2">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-10 text-center shadow-xs">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 mx-auto rounded-2xl flex items-center justify-center mb-3">
                {activeTab === 'komplain' && <MessageSquareWarning className="w-8 h-8" />}
                {activeTab === 'rating' && <Star className="w-8 h-8" />}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mb-2">
                Modul {currentTabMeta?.label}
              </h2>
              <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
                Modul <strong>Retur Barang</strong>, <strong>Pengembalian Dana</strong>, dan <strong>Pengiriman Gagal</strong> sudah aktif penuh. Fitur <strong>{currentTabMeta?.label}</strong> sedang disiapkan untuk pembaruan berikutnya.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab(activeTabPool[0]?.id || 'retur')}
                className="mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer transition-colors"
              >
                Kembali ke Retur Barang
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
