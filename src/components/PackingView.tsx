import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PackageOpen, ScanBarcode, Lock } from 'lucide-react';
import { UserSession, ProductItem } from '../types';
import { MobileExpandingTabs } from './common/MobileExpandingTabs';
import { PageInfoButton } from './common/PageInfoButton';
import { UniversalPackingWorkspace } from './packing/UniversalPackingWorkspace';
import { UniversalHandoverWorkspace } from './packing/UniversalHandoverWorkspace';
import { canAccessPackingScan, canAccessPackingHandover } from '../services/permissions';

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
  const allowPackingScan = !session || canAccessPackingScan(session);
  const allowHandover = !session || canAccessPackingHandover(session);

  const clampAllowedMode = useCallback(
    (requested?: PackingWorkspaceMode): PackingWorkspaceMode => {
      if (requested === 'handover' && allowHandover) return 'handover';
      if (requested === 'packing' && allowPackingScan) return 'packing';
      if (allowPackingScan) return 'packing';
      if (allowHandover) return 'handover';
      return 'packing';
    },
    [allowPackingScan, allowHandover]
  );

  const [activeMode, setActiveMode] = useState<PackingWorkspaceMode>(() => {
    if (initialMode) return clampAllowedMode(initialMode);
    if (typeof window !== 'undefined' && (window as any).__wms_pending_packing_mode) {
      const pending = (window as any).__wms_pending_packing_mode as PackingWorkspaceMode;
      (window as any).__wms_pending_packing_mode = undefined;
      return clampAllowedMode(pending);
    }
    try {
      const saved = sessionStorage.getItem('wms_packing_active_mode_v1');
      if (saved === 'packing' || saved === 'handover') return clampAllowedMode(saved);
    } catch {}
    return clampAllowedMode('packing');
  });

  const [visitedModes, setVisitedModes] = useState<Record<PackingWorkspaceMode, boolean>>(() => ({
    packing: allowPackingScan && activeMode === 'packing',
    handover: allowHandover && activeMode === 'handover',
  }));

  useEffect(() => {
    const safeMode = clampAllowedMode(activeMode);
    if (safeMode !== activeMode) {
      setActiveMode(safeMode);
      return;
    }
    try {
      sessionStorage.setItem('wms_packing_active_mode_v1', activeMode);
    } catch {}
    setVisitedModes((prev) => (prev[activeMode] ? prev : { ...prev, [activeMode]: true }));
  }, [activeMode, clampAllowedMode]);

  useEffect(() => {
    const consumePending = () => {
      if (typeof window === 'undefined') return;
      const pending = (window as any).__wms_pending_packing_mode as PackingWorkspaceMode | undefined;
      if (pending === 'packing' || pending === 'handover') {
        (window as any).__wms_pending_packing_mode = undefined;
        setActiveMode(clampAllowedMode(pending));
      }
    };
    consumePending();

    const handleModeEvent = (e: Event) => {
      const mode = (e as CustomEvent)?.detail?.mode as PackingWorkspaceMode | undefined;
      if (mode === 'packing' || mode === 'handover') {
        (window as any).__wms_pending_packing_mode = undefined;
        setActiveMode(clampAllowedMode(mode));
      }
    };
    window.addEventListener('wms_open_packing_mode', handleModeEvent);
    return () => window.removeEventListener('wms_open_packing_mode', handleModeEvent);
  }, [clampAllowedMode]);

  const tabItems = useMemo(
    () => [
      ...(allowPackingScan
        ? [
            {
              id: 'packing' as PackingWorkspaceMode,
              label: 'Scan Packing',
              icon: PackageOpen,
              buttonId: 'tab-packing-station',
            },
          ]
        : []),
      ...(allowHandover
        ? [
            {
              id: 'handover' as PackingWorkspaceMode,
              label: 'Serah Terima Kurir',
              icon: ScanBarcode,
              buttonId: 'tab-handover-universal',
            },
          ]
        : []),
    ],
    [allowPackingScan, allowHandover]
  );

  if (!allowPackingScan && !allowHandover) {
    return (
      <div className="p-4 w-full max-w-full">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b2e] p-8 text-center space-y-2">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-800 dark:text-white">
            Akses Packing &amp; Scan Paket Belum Diaktifkan
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Hubungi Superadmin untuk mengaktifkan izin <b>Packing &amp; Scan Paket (Kurir)</b> di Manajemen User.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-2.5 sm:p-4 space-y-4 w-full max-w-full pb-24">
      {/* Header + 2-Tab Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {activeMode === 'packing'
              ? 'Scan Packing & Verifikasi Pesanan'
              : 'Scan Serah Terima Kurir (Universal)'}
          </h1>
          <PageInfoButton title={activeMode === 'packing' ? 'Info Mode Packing' : 'Info Serah Terima Kurir'}>
            <p>
              {activeMode === 'packing'
                ? 'Cocokkan isi paket via scan SKU lintas channel dengan timestamp petugas untuk bukti banding marketplace.'
                : 'Scan resi / no. pesanan lintas channel + kamera HP, otomatis masuk Menunggu Pickup/Drop & cetak Surat Jalan.'}
            </p>
          </PageInfoButton>
        </div>

        {tabItems.length > 1 && (
          <MobileExpandingTabs<PackingWorkspaceMode>
            ariaLabel="Mode Packing & Serah Terima Kurir"
            activeId={activeMode}
            onChange={(mode) => setActiveMode(clampAllowedMode(mode))}
            expandOnMobile={false}
            items={tabItems}
          />
        )}
      </div>

      {allowPackingScan && visitedModes.packing && (
        <div className={activeMode === 'packing' ? 'block' : 'hidden'}>
          <UniversalPackingWorkspace
            session={session}
            productCatalog={productCatalog}
            onShowToast={onShowToast}
            isVisible={activeMode === 'packing'}
          />
        </div>
      )}
      {allowHandover && visitedModes.handover && (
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
