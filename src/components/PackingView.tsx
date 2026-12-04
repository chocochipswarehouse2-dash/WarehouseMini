import React, { useState, useEffect } from 'react';
import { PackageOpen, ScanBarcode } from 'lucide-react';
import { UserSession, ProductItem } from '../types';
import { MobileExpandingTabs } from './common/MobileExpandingTabs';
import { UniversalPackingWorkspace } from './packing/UniversalPackingWorkspace';
import { UniversalHandoverWorkspace } from './packing/UniversalHandoverWorkspace';

export type PackingWorkspaceMode = 'packing' | 'handover';

export interface PackingViewProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  initialMode?: PackingWorkspaceMode;
}

export const PackingView: React.FC<PackingViewProps> = ({
  session = null,
  productCatalog = [],
  onShowToast = () => {},
  initialMode,
}) => {
  const [activeMode, setActiveMode] = useState<PackingWorkspaceMode>(() => {
    if (initialMode) return initialMode;
    if (typeof window !== 'undefined' && (window as any).__wms_pending_packing_mode) {
      const pending = (window as any).__wms_pending_packing_mode as PackingWorkspaceMode;
      (window as any).__wms_pending_packing_mode = undefined;
      return pending;
    }
    try {
      const saved = sessionStorage.getItem('wms_packing_active_mode_v1');
      if (saved === 'packing' || saved === 'handover') return saved;
    } catch {}
    return 'packing';
  });
  const [visitedModes, setVisitedModes] = useState<Record<PackingWorkspaceMode, boolean>>(() => ({
    packing: true,
    handover: activeMode === 'handover',
  }));

  useEffect(() => {
    try {
      sessionStorage.setItem('wms_packing_active_mode_v1', activeMode);
    } catch {}
    setVisitedModes((prev) => (prev[activeMode] ? prev : { ...prev, [activeMode]: true }));
  }, [activeMode]);

  useEffect(() => {
    const consumePending = () => {
      if (typeof window === 'undefined') return;
      const pending = (window as any).__wms_pending_packing_mode as PackingWorkspaceMode | undefined;
      if (pending === 'packing' || pending === 'handover') {
        (window as any).__wms_pending_packing_mode = undefined;
        setActiveMode(pending);
      }
    };
    consumePending();

    const handleModeEvent = (e: Event) => {
      const mode = (e as CustomEvent)?.detail?.mode as PackingWorkspaceMode | undefined;
      if (mode === 'packing' || mode === 'handover') {
        (window as any).__wms_pending_packing_mode = undefined;
        setActiveMode(mode);
      }
    };
    window.addEventListener('wms_open_packing_mode', handleModeEvent);
    return () => window.removeEventListener('wms_open_packing_mode', handleModeEvent);
  }, []);

  return (
    <div className="p-2.5 sm:p-4 space-y-4 w-full max-w-full pb-24">
      {/* Header + 2-Tab Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {activeMode === 'packing'
              ? 'Scan Packing & Verifikasi Pesanan'
              : 'Scan Serah Terima Kurir (Universal)'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {activeMode === 'packing'
              ? 'Cocokkan isi paket via scan SKU lintas channel dengan timestamp petugas untuk bukti banding marketplace.'
              : 'Scan resi / no. pesanan lintas channel + kamera HP, otomatis masuk Menunggu Pickup/Drop & cetak Surat Jalan.'}
          </p>
        </div>

        <MobileExpandingTabs<PackingWorkspaceMode>
          ariaLabel="Mode Packing & Serah Terima Kurir"
          activeId={activeMode}
          onChange={setActiveMode}
          expandOnMobile={false}
          items={[
            {
              id: 'packing',
              label: 'Scan Packing',
              icon: PackageOpen,
              buttonId: 'tab-packing-station',
            },
            {
              id: 'handover',
              label: 'Serah Terima Kurir',
              icon: ScanBarcode,
              buttonId: 'tab-handover-universal',
            },
          ]}
        />
      </div>

      {visitedModes.packing && (
        <div className={activeMode === 'packing' ? 'block' : 'hidden'}>
          <UniversalPackingWorkspace
            session={session}
            productCatalog={productCatalog}
            onShowToast={onShowToast}
            isVisible={activeMode === 'packing'}
          />
        </div>
      )}
      {visitedModes.handover && (
        <div className={activeMode === 'handover' ? 'block' : 'hidden'}>
          <UniversalHandoverWorkspace
            session={session}
            productCatalog={productCatalog}
            onShowToast={onShowToast}
            isVisible={activeMode === 'handover'}
          />
        </div>
      )}
    </div>
  );
};
