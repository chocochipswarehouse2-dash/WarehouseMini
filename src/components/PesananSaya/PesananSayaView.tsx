import React, { useState, useEffect, useMemo, startTransition } from 'react';
import { 
  Package, Store, ShoppingBag, 
  Globe, ShoppingCart, Tag, Radio, FileSpreadsheet, Layers, BarChart3, Gift 
} from 'lucide-react';
import { UserSession, ProductItem } from '../../types';
import { ManualShipmentTab } from './ManualShipmentTab';
import { IGLiveTab } from './IGLiveTab';
import { InternalRequestTab } from './InternalRequestTab';
import { AllOrdersUnifiedTab } from './AllOrdersUnifiedTab';
import { OrderAnalyticsDashboardTab } from './OrderAnalyticsDashboardTab';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { getSavedModuleSubTab, saveModuleSubTab } from '../../utils/workspaceState';
import {
  ALL_ONLINE_REPORT_MARKETPLACES,
  OnlineMarketplace,
} from '../../services/onlineFulfilmentService';
import {
  canAccessUnifiedAllOrdersTab,
  resolveAllowedUnifiedChannels,
} from '../../services/unifiedOrdersService';
import { OnlineDailyCutoffReportModal } from './OnlineFulfilment/OnlineDailyCutoffReportModal';
import { canAccessOrderAnalyticsTab } from '../../services/orderAnalyticsService';
import { useWorkspacePane } from '../../contexts/WorkspacePaneContext';

interface PesananSayaViewProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onRefreshCatalog?: () => Promise<void> | void;
  isPageVisible?: boolean;
  isDesktopViewport?: boolean;
}

type TabType = 'all_orders' | 'analisa' | 'manual_shipment' | 'internal_request' | 'shopee' | 'iglive' | 'tiktok' | 'website' | 'woocommerce' | 'lazada';

import { canAccessInternalRequestTab, hasPermission, isSuperadmin, isStoreAccountSession } from '../../services/permissions';
import { ShopeeTab } from './ShopeeTab';
import { TikTokTab } from './TikTokTab';
import { WebsiteTab } from './WebsiteTab';
import { WooCommerceTab } from './WooCommerceTab';

// Add to TabConfig
interface TabConfig {
  id: TabType;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  isComingSoon?: boolean;
  permissionKey?: string;
}

export const PesananSayaView: React.FC<PesananSayaViewProps> = React.memo(({
  session,
  productCatalog,
  onShowToast,
  onRefreshCatalog,
  isPageVisible = true,
  isDesktopViewport = true,
}) => {
  const { isCompactPane } = useWorkspacePane();
  const userIsAdmin = isSuperadmin(session);
  const allowedUnifiedChannels = useMemo(
    () => resolveAllowedUnifiedChannels(session),
    [session]
  );
  const canShowAllOrdersTab = useMemo(
    () => canAccessUnifiedAllOrdersTab(session),
    [session]
  );
  const canShowAnalyticsTab = useMemo(
    () => canAccessOrderAnalyticsTab(session),
    [session]
  );

  const canShowInternalRequestTab = useMemo(
    () => canAccessInternalRequestTab(session),
    [session]
  );

  const tabs = useMemo(() => {
    const channelTabs: TabConfig[] = [
      { id: 'manual_shipment', label: 'Store', shortLabel: 'Store', icon: Store, color: 'bg-indigo-600 shadow-indigo-600/25 ring-indigo-500/50', permissionKey: 'tab_ops_pesanan_manual_shipment' },
      { id: 'internal_request', label: 'Internal Request', shortLabel: 'Internal', icon: Gift, color: 'bg-pink-600 shadow-pink-600/25 ring-pink-500/50', permissionKey: 'tab_ops_pesanan_internal_request' },
      { id: 'shopee', label: 'Shopee', shortLabel: 'Shopee', icon: ShoppingBag, color: 'bg-orange-600 shadow-orange-600/25 ring-orange-500/50', permissionKey: 'tab_ops_pesanan_shopee' },
      { id: 'website', label: 'Website', shortLabel: 'Website', icon: Globe, color: 'bg-cyan-600 shadow-cyan-600/25 ring-cyan-500/50', permissionKey: 'tab_ops_pesanan_website' },
      { id: 'iglive', label: 'IG Live', shortLabel: 'IG Live', icon: Radio, color: 'bg-gradient-to-r from-pink-600 to-rose-600 shadow-pink-600/25 ring-pink-500/50', permissionKey: 'tab_ops_pesanan_iglive' },
      { id: 'tiktok', label: 'TikTok & Tokopedia', shortLabel: 'TikTok', icon: ShoppingBag, color: 'bg-rose-600 shadow-rose-600/25 ring-rose-500/50', permissionKey: 'tab_ops_pesanan_tiktok' },
      { id: 'woocommerce', label: 'WooCommerce', shortLabel: 'Woo', icon: ShoppingCart, color: 'bg-purple-600 shadow-purple-600/25 ring-purple-500/50', permissionKey: 'tab_ops_pesanan_woocommerce' },
      { id: 'lazada', label: 'Lazada', shortLabel: 'Lazada', icon: Tag, color: 'bg-sky-700 shadow-sky-700/25 ring-sky-600/50', isComingSoon: true, permissionKey: 'tab_ops_pesanan_lazada' },
    ];
    const permittedChannelTabs = channelTabs.filter(tab => {
      if (tab.id === 'internal_request') return canShowInternalRequestTab;
      return userIsAdmin || !tab.permissionKey || hasPermission(session, tab.permissionKey);
    });

    const leadingTabs: TabConfig[] = [];
    if (canShowAllOrdersTab) {
      leadingTabs.push({
        id: 'all_orders',
        label: 'Semua Pesanan',
        shortLabel: 'Semua',
        icon: Layers,
        color: 'bg-slate-900 dark:bg-indigo-600 shadow-slate-900/25 ring-slate-700/40',
      });
    }
    if (canShowAnalyticsTab) {
      leadingTabs.push({
        id: 'analisa',
        label: 'Analisa',
        shortLabel: 'Analisa',
        icon: BarChart3,
        color: 'bg-indigo-600 shadow-indigo-600/25 ring-indigo-500/50',
      });
    }
    return [...leadingTabs, ...permittedChannelTabs];
  }, [session, userIsAdmin, canShowAllOrdersTab, canShowAnalyticsTab, canShowInternalRequestTab]);

  const [activeTab, setActiveTab] = useState<TabType>(() => {
    if (typeof window !== 'undefined') {
      const pending = (window as any).__wms_pending_pesanan_target;
      if (pending?.tab && tabs.some(t => t.id === pending.tab)) {
        return pending.tab as TabType;
      }
    }
    if (canShowAllOrdersTab && tabs.some(t => t.id === 'all_orders')) {
      return 'all_orders';
    }
    const saved = getSavedModuleSubTab(
      'pesanan_saya',
      tabs.map((t) => t.id),
      session?.username
    );
    if (saved) return saved;
    if (tabs.some(t => t.id === 'manual_shipment')) return 'manual_shipment';
    return tabs.length > 0 ? tabs[0].id : 'manual_shipment';
  });

  useEffect(() => {
    saveModuleSubTab('pesanan_saya', activeTab, session?.username);
  }, [activeTab, session?.username]);

  // Lazy Visited-Tab Keep-Alive hanya di Desktop (>= 1024px); di HP (< 1024px) render 1 tab aktif saja agar RAM & CPU PWA ringan
  const [mountedTabs, setMountedTabs] = useState<Set<TabType>>(() => new Set([activeTab]));

  useEffect(() => {
    if (tabs.length === 0) return;
    if (!tabs.some(t => t.id === activeTab)) {
      const fallback = (canShowAllOrdersTab && tabs.some(t => t.id === 'all_orders'))
        ? 'all_orders'
        : tabs[0].id;
      setActiveTab(fallback);
      setMountedTabs(new Set([fallback]));
    }
  }, [tabs, activeTab, canShowAllOrdersTab]);

  useEffect(() => {
    setMountedTabs((prev) => {
      if (!isDesktopViewport) {
        if (prev.size === 1 && prev.has(activeTab)) return prev;
        return new Set([activeTab]);
      }
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab, isDesktopViewport]);

  useEffect(() => {
    const applyTarget = (detail: any) => {
      if (!detail) return;
      const requestedTab = detail.tab || detail.subTab || 'manual_shipment';
      const targetTab = (requestedTab === 'dashboard' ? 'manual_shipment' : requestedTab) as TabType;
      if (tabs.some(t => t.id === targetTab)) {
        setActiveTab(targetTab);
      }
    };

    if (typeof window !== 'undefined' && (window as any).__wms_pending_pesanan_target) {
      applyTarget((window as any).__wms_pending_pesanan_target);
    }

    const handleOpenTarget = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      applyTarget(detail);
    };

    window.addEventListener('wms_open_pesanan_target', handleOpenTarget);
    return () => window.removeEventListener('wms_open_pesanan_target', handleOpenTarget);
  }, [tabs]);

  const allowedReportMarketplaces = useMemo<OnlineMarketplace[]>(() => {
    if (isStoreAccountSession(session)) return [];
    return ALL_ONLINE_REPORT_MARKETPLACES.filter(
      (mp) => userIsAdmin || hasPermission(session, `tab_ops_pesanan_${mp}`)
    );
  }, [session, userIsAdmin]);
  const canAccessCutoffReport = allowedReportMarketplaces.length > 0;
  const [showCutoffReportModal, setShowCutoffReportModal] = useState<boolean>(false);
  const [cutoffInitialMarketplaces, setCutoffInitialMarketplaces] = useState<
    OnlineMarketplace[] | undefined
  >(undefined);

  useEffect(() => {
    if (!canAccessCutoffReport) return;
    const handleOpenCutoff = (e: Event) => {
      const mp = (e as CustomEvent)?.detail?.marketplace as OnlineMarketplace | undefined;
      if (mp && allowedReportMarketplaces.includes(mp)) {
        setCutoffInitialMarketplaces([mp]);
      } else {
        setCutoffInitialMarketplaces(undefined);
      }
      setShowCutoffReportModal(true);
    };
    window.addEventListener('wms_open_online_cutoff_report', handleOpenCutoff);
    return () => window.removeEventListener('wms_open_online_cutoff_report', handleOpenCutoff);
  }, [canAccessCutoffReport, allowedReportMarketplaces]);

  const renderDummyTab = (name: string) => (
    <div className="flex flex-col items-center justify-center py-20 px-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-center">
      <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-2">
        <Package className="w-8 h-8 text-slate-400" />
      </div>
      <h3 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Penanganan Pesanan {name}</h3>
      <p className="text-slate-500 dark:text-slate-400 max-w-md">
        Modul integrasi {name} sedang dalam pengembangan. Nantinya semua pesanan dari platform ini akan masuk dan dikelola di sini.
      </p>
      <div className="mt-3 px-2 py-1.5 bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 text-xs font-bold rounded-full border border-amber-200 dark:border-amber-800/50">
        Masih Dummy (Coming Soon)
      </div>
    </div>
  );

  return (
    <div className={`flex flex-col ${isCompactPane ? 'space-y-1.5 pb-2' : 'space-y-2 sm:space-y-3 pb-2 sm:pb-3'}`}>
      {/* Liquid Glass Sliding Pill & Mobile Expanding Channel Tabs */}
      <div className="shrink-0 print:hidden flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <MobileExpandingTabs
            ariaLabel="Kanal Pesanan"
            variant="pill"
            activeId={activeTab}
            onChange={(id) => startTransition(() => setActiveTab(id as TabType))}
            items={tabs.map((tab) => ({
              id: tab.id,
              label: tab.label,
              shortLabel: tab.shortLabel,
              icon: tab.icon,
              activePillClassName: tab.color,
              activeTextClassName: 'text-white',
              buttonId: `tab-pesanan-${tab.id}`,
              isComingSoon: tab.isComingSoon,
            }))}
          />
        </div>
        {canAccessCutoffReport && (
          <button
            type="button"
            onClick={() => {
              setCutoffInitialMarketplaces(undefined);
              setShowCutoffReportModal(true);
            }}
            className={`h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/70 inline-flex items-center gap-1.5 shrink-0 shadow-xs transition-colors cursor-pointer ${
              isCompactPane ? 'px-2' : 'px-3'
            }`}
            title="Rekap Laporan Cut-Off Harian (PDF & Excel)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className={isCompactPane ? 'inline' : 'hidden sm:inline'}>
              {isCompactPane ? 'Cut-Off' : 'Rekap Cut-Off'}
            </span>
            {!isCompactPane && <span className="sm:hidden">Cut-Off</span>}
          </button>
        )}
      </div>

      {/* Tab Content Area */}
      <div className="w-full">
        {tabs.length === 0 && (
          <div className="flex items-center justify-center py-12">
            <div className="text-center p-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm max-w-sm w-full mx-auto">
              <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-2">
                <Globe className="w-8 h-8" />
              </div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-white mb-2">Akses Ditolak</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Anda tidak memiliki akses ke fitur pesanan apapun. Silakan hubungi Superadmin.
              </p>
            </div>
          </div>
        )}

        {tabs.map((tab) => {
          const isVisible = activeTab === tab.id;
          if (!isVisible && (!isDesktopViewport || !mountedTabs.has(tab.id))) return null;
          const isTabActive = isPageVisible && isVisible;
          return (
            <div
              key={`${session?.username || 'anonymous'}:${tab.id}`}
              className={isVisible ? 'block w-full' : 'hidden print:hidden'}
              aria-hidden={!isVisible}
            >
              {tab.id === 'all_orders' && canShowAllOrdersTab && (
                <AllOrdersUnifiedTab
                  session={session}
                  productCatalog={productCatalog}
                  allowedChannels={allowedUnifiedChannels}
                  onShowToast={onShowToast}
                  onOpenChannelTab={(tabId, opts) => {
                    if (tabId === 'manual_shipment' && typeof window !== 'undefined') {
                      const target = {
                        tab: 'manual_shipment',
                        subTab: 'manual_shipment',
                        manualSubTab: 'rekap',
                        filterOrderType: opts?.manualOrderType || 'all',
                      };
                      (window as any).__wms_pending_pesanan_target = target;
                      window.dispatchEvent(
                        new CustomEvent('wms_open_pesanan_target', { detail: target })
                      );
                    }
                    if (tabs.some((t) => t.id === tabId)) {
                      startTransition(() => setActiveTab(tabId));
                    }
                  }}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'analisa' && canShowAnalyticsTab && (
                <OrderAnalyticsDashboardTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'manual_shipment' && (
                <ManualShipmentTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  onRefreshCatalog={onRefreshCatalog}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'internal_request' && canShowInternalRequestTab && (
                <InternalRequestTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'shopee' && (
                <ShopeeTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'iglive' && (
                <IGLiveTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'website' && (
                <WebsiteTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'tiktok' && (
                <TikTokTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'woocommerce' && (
                <WooCommerceTab
                  session={session}
                  productCatalog={productCatalog}
                  onShowToast={onShowToast}
                  isTabActive={isTabActive}
                />
              )}
              {tab.id === 'lazada' && <div className="py-2">{renderDummyTab('Lazada')}</div>}
            </div>
          );
        })}
      </div>

      {canAccessCutoffReport && (
        <OnlineDailyCutoffReportModal
          isOpen={showCutoffReportModal}
          onClose={() => setShowCutoffReportModal(false)}
          session={session}
          allowedMarketplaces={allowedReportMarketplaces}
          initialMarketplaces={cutoffInitialMarketplaces}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );
});
