import React, { useState } from 'react';
import { Store, Package } from 'lucide-react';
import { UserSession } from '../types';
import { MutasiStoreTab } from './PenerimaanBarang/MutasiStoreTab';
import { PenerimaanPaketTab } from './PenerimaanBarang/PenerimaanPaketTab';
import { MobileExpandingTabs } from './common/MobileExpandingTabs';

interface PenerimaanBarangViewProps {
  session?: UserSession | null;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const PenerimaanBarangView: React.FC<PenerimaanBarangViewProps> = ({
  session = null,
  onShowToast = () => {},
}) => {
  const [instrumentTab, setInstrumentTab] = useState<'store' | 'paket'>('store');

  return (
    <div className="p-2 sm:p-4 space-y-4 w-full max-w-full pb-24">
      <MobileExpandingTabs<'store' | 'paket'>
        ariaLabel="Tab Penerimaan Barang"
        activeId={instrumentTab}
        onChange={setInstrumentTab}
        expandOnMobile={false}
        items={[
          { id: 'store', label: 'Store', icon: Store, buttonId: 'tab-instrument-store' },
          { id: 'paket', label: 'Paket', icon: Package, buttonId: 'tab-instrument-paket' },
        ]}
      />

      {instrumentTab === 'store' && (
        <MutasiStoreTab session={session} onShowToast={onShowToast} />
      )}

      {instrumentTab === 'paket' && (
        <PenerimaanPaketTab session={session} onShowToast={onShowToast} />
      )}
    </div>
  );
};
