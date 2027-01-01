import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  ClipboardCheck,
  FlaskConical,
  PackagePlus,
  Printer,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../../types';
import type { StoreServiceSubTab } from '../../../services/storeServicesHubService';
import { ExpandingTabItem, MobileExpandingTabs } from '../../common/MobileExpandingTabs';
import { PageInfoButton } from '../../common/PageInfoButton';
import { StoreBarcodeRequestSection } from './StoreBarcodeRequestSection';
import { StoreSjCheckSection } from './StoreSjCheckSection';
import { StoreBuyingStaffSection } from './StoreBuyingStaffSection';
import { StoreProductRequestSection } from './StoreProductRequestSection';
import { StoreLabelPaketSection } from './StoreLabelPaketSection';

export type { StoreServiceSubTab };

interface StoreServicesHubTabProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  isStoreUser: boolean;
  userAssignedStore: string;
  userIsAdmin: boolean;
  initialSubTab?: StoreServiceSubTab;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const StoreServicesHubTab: React.FC<StoreServicesHubTabProps> = ({
  session,
  productCatalog,
  isStoreUser,
  userAssignedStore,
  userIsAdmin,
  initialSubTab = 'barcode',
  onShowToast,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<StoreServiceSubTab>(() => {
    if (typeof window !== 'undefined') {
      const pending = (window as any).__wms_pending_store_service_target;
      if (
        pending?.subTab === 'barcode' ||
        pending?.subTab === 'cek_sj' ||
        pending?.subTab === 'buying_staff' ||
        pending?.subTab === 'request_produk' ||
        pending?.subTab === 'label_paket'
      ) {
        return pending.subTab;
      }
    }
    return initialSubTab;
  });
  const [visitedSubTabs, setVisitedSubTabs] = useState<Set<StoreServiceSubTab>>(
    () => new Set([activeSubTab])
  );
  const [focusedTarget, setFocusedTarget] = useState<{
    subTab: StoreServiceSubTab;
    query: string;
    token: number;
  } | null>(() => {
    if (typeof window !== 'undefined') {
      const pending = (window as any).__wms_pending_store_service_target;
      if (pending?.subTab && pending?.query) {
        return {
          subTab: pending.subTab as StoreServiceSubTab,
          query: String(pending.query),
          token: Date.now(),
        };
      }
    }
    return null;
  });

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
      setVisitedSubTabs((prev) => {
        if (prev.has(initialSubTab)) return prev;
        const next = new Set(prev);
        next.add(initialSubTab);
        return next;
      });
    }
  }, [initialSubTab]);

  useEffect(() => {
    const applyTarget = (raw: any) => {
      if (!raw || typeof raw !== 'object') return;
      const st = raw.subTab as StoreServiceSubTab | undefined;
      if (
        st === 'barcode' ||
        st === 'cek_sj' ||
        st === 'buying_staff' ||
        st === 'request_produk' ||
        st === 'label_paket'
      ) {
        setActiveSubTab(st);
        setVisitedSubTabs((prev) => {
          if (prev.has(st)) return prev;
          const next = new Set(prev);
          next.add(st);
          return next;
        });
        if (raw.query) {
          setFocusedTarget({
            subTab: st,
            query: String(raw.query).trim(),
            token: Date.now(),
          });
        }
      }
      if (typeof window !== 'undefined') {
        delete (window as any).__wms_pending_store_service_target;
      }
    };

    if (typeof window !== 'undefined' && (window as any).__wms_pending_store_service_target) {
      applyTarget((window as any).__wms_pending_store_service_target);
    }

    const handleOpenStoreSvc = (e: Event) => {
      applyTarget((e as CustomEvent)?.detail);
    };
    window.addEventListener('wms_open_store_service_target', handleOpenStoreSvc);
    return () => window.removeEventListener('wms_open_store_service_target', handleOpenStoreSvc);
  }, []);

  const handleSelectSubTab = (tabId: StoreServiceSubTab) => {
    setActiveSubTab(tabId);
    setVisitedSubTabs((prev) => {
      if (prev.has(tabId)) return prev;
      const next = new Set(prev);
      next.add(tabId);
      return next;
    });
  };

  const tabItems = useMemo<ExpandingTabItem<StoreServiceSubTab>[]>(
    () => [
      {
        id: 'barcode',
        label: 'Request Barcode',
        shortLabel: 'Barcode',
        desktopLabel: 'Request Barcode',
        icon: Barcode,
        badge: 'Uji coba',
        badgeVariant: 'amber',
        buttonId: 'tab-store-service-barcode',
      },
      {
        id: 'cek_sj',
        label: 'Cek Surat Jalan',
        shortLabel: 'Cek SJ',
        desktopLabel: 'Cek Surat Jalan',
        icon: ClipboardCheck,
        badge: 'Uji coba',
        badgeVariant: 'amber',
        buttonId: 'tab-store-service-cek-sj',
      },
      {
        id: 'buying_staff',
        label: 'Buying Staff',
        shortLabel: 'Buying Staff',
        desktopLabel: 'Buying Staff',
        icon: ShoppingBag,
        badge: 'Uji coba',
        badgeVariant: 'amber',
        buttonId: 'tab-store-service-buying-staff',
      },
      {
        id: 'request_produk',
        label: 'Request Produk',
        shortLabel: 'Req. Produk',
        desktopLabel: 'Request Produk',
        icon: PackagePlus,
        badge: 'Uji coba',
        badgeVariant: 'amber',
        buttonId: 'tab-store-service-request-produk',
      },
      {
        id: 'label_paket',
        label: 'Label Paket',
        shortLabel: 'Label',
        desktopLabel: 'Label Paket',
        icon: Printer,
        buttonId: 'tab-store-service-label-paket',
      },
    ],
    []
  );

  return (
    <div className="w-full max-w-full space-y-3 pb-[calc(110px+env(safe-area-inset-bottom))] lg:pb-4">
      {/* Header & Development Trial Status Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                Layanan Store
              </h2>
              {activeSubTab !== 'label_paket' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80">
                  <FlaskConical className="w-3 h-3 shrink-0" />
                  On Progress Development · Uji Coba
                </span>
              )}
              <PageInfoButton title="Panduan Layanan Store (Tahap Uji Coba)">
                <p>
                  Modul ini menghimpun 5 layanan operasional antara Store dan Warehouse yang sedang dalam tahap pengembangan uji coba:
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong>Request Barcode:</strong> Store mengajukan daftar cetak barcode pengganti. Warehouse mencetak dengan pembatas nama Store lalu mengatur pengiriman sesuai jadwal kirim.
                  </li>
                  <li>
                    <strong>Cek Surat Jalan (Privat):</strong> Impor file Surat Jalan CSV/Excel, cek fisik, lampirkan foto terkompresi (tersimpan di Google Drive), lalu kirim selisih via salin WA atau chat langsung ke Warehouse. Data privat per Store.
                  </li>
                  <li>
                    <strong>Buying Staff:</strong> Pengajuan pembelian produk karyawan dengan sumber barang per item. Jika dari Store, wajib mengisi No. Surat Jalan ke WH. Notifikasi email otomatis terkirim ke HRD, Finance, dan MD.
                  </li>
                  <li>
                    <strong>Request Produk ke Store:</strong> Hanya melayani Kurir Internal (jadwal kirim) atau Instan / Same Day dengan koordinasi stok terlebih dahulu lewat chat langsung ke Warehouse.
                  </li>
                  <li>
                    <strong>Label Paket:</strong> Buat &amp; cetak label A6 Store dengan <strong>ID Paket manual</strong> dan <strong>Nama PIC Store wajib diisi</strong> (tidak ikut tercetak di label, tersimpan sebagai penanda di rekap <strong>Histori Label</strong>). Seluruh <strong>Histori</strong> dan <strong>Auto-Fill</strong> terisolasi sesuai user login.
                  </li>
                </ul>
              </PageInfoButton>
            </div>
            {activeSubTab !== 'label_paket' && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fitur ini dapat langsung dicoba oleh tim Store &amp; Warehouse. Alur kerja, notifikasi, dan penyimpanan terus disempurnakan selama masa uji coba.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            {isStoreUser && userAssignedStore ? (
              <span className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium">
                <Store className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate max-w-[200px]">{userAssignedStore}</span>
              </span>
            ) : !isStoreUser || userIsAdmin ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-300 font-medium">
                Mode Warehouse · Semua Store
              </span>
            ) : null}
          </div>
        </div>

        {/* 4-Module Sub-Tab Switcher */}
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
          <MobileExpandingTabs
            items={tabItems}
            activeId={activeSubTab}
            onChange={handleSelectSubTab}
            ariaLabel="Pilih Layanan Store"
            variant="pill"
            expandOnMobile={false}
          />
        </div>
      </div>

      {/* Lazy-Mounted Feature Panels (0-byte egress for unvisited sub-tabs) */}
      <div className="w-full">
        {visitedSubTabs.has('barcode') && (
          <div className={activeSubTab === 'barcode' ? 'block' : 'hidden'}>
            <StoreBarcodeRequestSection
              session={session}
              productCatalog={productCatalog}
              isStoreUser={isStoreUser}
              userAssignedStore={userAssignedStore}
              userIsAdmin={userIsAdmin}
              focusedQuery={focusedTarget?.subTab === 'barcode' ? focusedTarget.query : undefined}
              focusToken={focusedTarget?.subTab === 'barcode' ? focusedTarget.token : undefined}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {visitedSubTabs.has('cek_sj') && (
          <div className={activeSubTab === 'cek_sj' ? 'block' : 'hidden'}>
            <StoreSjCheckSection
              session={session}
              productCatalog={productCatalog}
              isStoreUser={isStoreUser}
              userAssignedStore={userAssignedStore}
              userIsAdmin={userIsAdmin}
              focusedQuery={focusedTarget?.subTab === 'cek_sj' ? focusedTarget.query : undefined}
              focusToken={focusedTarget?.subTab === 'cek_sj' ? focusedTarget.token : undefined}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {visitedSubTabs.has('buying_staff') && (
          <div className={activeSubTab === 'buying_staff' ? 'block' : 'hidden'}>
            <StoreBuyingStaffSection
              session={session}
              productCatalog={productCatalog}
              isStoreUser={isStoreUser}
              userAssignedStore={userAssignedStore}
              userIsAdmin={userIsAdmin}
              focusedQuery={focusedTarget?.subTab === 'buying_staff' ? focusedTarget.query : undefined}
              focusToken={focusedTarget?.subTab === 'buying_staff' ? focusedTarget.token : undefined}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {visitedSubTabs.has('request_produk') && (
          <div className={activeSubTab === 'request_produk' ? 'block' : 'hidden'}>
            <StoreProductRequestSection
              session={session}
              productCatalog={productCatalog}
              isStoreUser={isStoreUser}
              userAssignedStore={userAssignedStore}
              userIsAdmin={userIsAdmin}
              focusedQuery={focusedTarget?.subTab === 'request_produk' ? focusedTarget.query : undefined}
              focusToken={focusedTarget?.subTab === 'request_produk' ? focusedTarget.token : undefined}
              onShowToast={onShowToast}
            />
          </div>
        )}

        {visitedSubTabs.has('label_paket') && (
          <div className={activeSubTab === 'label_paket' ? 'block' : 'hidden'}>
            <StoreLabelPaketSection
              session={session}
              isStoreUser={isStoreUser}
              userAssignedStore={userAssignedStore}
              userIsAdmin={userIsAdmin}
              onShowToast={onShowToast}
            />
          </div>
        )}
      </div>
    </div>
  );
};
