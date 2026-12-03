import React from 'react';
import { X, ScanBarcode } from 'lucide-react';
import { OnlineOrder } from '../../../services/onlineFulfilmentService';
import { UserSession, ProductItem } from '../../../types';
import { UniversalHandoverWorkspace } from '../../packing/UniversalHandoverWorkspace';
import { UniversalHandoverSession } from '../../../services/universalFulfilmentScanService';

interface OnlineHandoverScanModalProps {
  allOrders: OnlineOrder[];
  saving: boolean;
  marketplaceLabel?: string;
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onUniversalCommitted?: (savedSession: UniversalHandoverSession) => void;
  onClose: () => void;
  onConfirmHandover?: (scannedOrders: OnlineOrder[]) => Promise<void>;
}

export const OnlineHandoverScanModal: React.FC<OnlineHandoverScanModalProps> = ({
  allOrders,
  saving,
  marketplaceLabel = 'Semua Channel',
  session = null,
  productCatalog,
  onShowToast,
  onUniversalCommitted,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 print:hidden">
      <div className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[93vh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                Scan Serah Terima Paket Kurir (Universal)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Dibuka dari {marketplaceLabel} · Mendukung scanner fisik & Kamera HP lintas Shopee, TikTok, Website, WooCommerce, IG Live, Manual/Alter & Retur.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
          <UniversalHandoverWorkspace
            session={session}
            prefetchedOnlineOrders={allOrders}
            productCatalog={productCatalog}
            onShowToast={onShowToast}
            compactModalMode={true}
            cameraScannerId="modal-universal-handover-cam"
            onCommitted={(saved) => {
              if (onUniversalCommitted) onUniversalCommitted(saved);
            }}
          />
        </div>
      </div>
    </div>
  );
};
