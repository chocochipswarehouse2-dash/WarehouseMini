import React, { useState } from 'react';
import { Store, Package } from 'lucide-react';
import { UserSession } from '../types';
import { PengirimanStoreTab } from './Pengiriman/PengirimanStoreTab';
import { PengirimanPaketTab } from './Pengiriman/PengirimanPaketTab';
import { MobileExpandingTabs } from './common/MobileExpandingTabs';

interface PengirimanViewProps {
  session?: UserSession | null;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const PengirimanView: React.FC<PengirimanViewProps> = ({
  session = null,
  onShowToast = () => {},
}) => {
  const [instrumentTab, setInstrumentTab] = useState<'store' | 'paket'>('store');

  return (
    <div className="p-2 sm:p-4 space-y-4 w-full max-w-full pb-24">
      <MobileExpandingTabs<'store' | 'paket'>
        ariaLabel="Tab Pengiriman"
        activeId={instrumentTab}
        onChange={setInstrumentTab}
        expandOnMobile={false}
        items={[
          { id: 'store', label: 'Store', icon: Store, buttonId: 'tab-pengiriman-store' },
          { id: 'paket', label: 'Paket', icon: Package, buttonId: 'tab-pengiriman-paket' },
        ]}
      />

      {instrumentTab === 'store' && (
        <PengirimanStoreTab session={session} onShowToast={onShowToast} />
      )}

      {instrumentTab === 'paket' && (
        <PengirimanPaketTab session={session} onShowToast={onShowToast} />
      )}
    </div>
  );
};
