import React, { useState, useEffect } from 'react';
import {
  ClipboardCheck,
  Layers,
  Scissors,
  Tag,
} from 'lucide-react';
import { UserSession, ProductItem, PerbaikanTicket } from '../types';
import { LaporanQcView } from './LaporanQcView';
import { PerbaikanView } from './PerbaikanView';
import {
  getCachedQcReportsSync,
  getCachedPerbaikanTicketsSync,
  ensureLightweightQcStorage,
} from '../services/supabase';
import { MobileExpandingTabs } from './common/MobileExpandingTabs';

interface QualityControlViewProps {
  session: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onRefreshCatalog?: (forceRefresh?: boolean) => Promise<any>;
}

export type QcMainTab = 'form_laporan' | 'riwayat_laporan' | 'perbaikan' | 'acc_defect';

export const QualityControlView: React.FC<QualityControlViewProps> = ({
  session,
  productCatalog = [],
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<QcMainTab>('form_laporan');
  const [targetSearchTicket, setTargetSearchTicket] = useState<string | undefined>(undefined);

  // Real-time badge stats for Riwayat Laporan, Perbaikan (Cuci + Permak), & Defect
  const [stats, setStats] = useState({
    riwayatTotal: 0,
    riwayatReject: 0,
    perbaikan: 0,
    defect: 0,
  });

  const recalculateStats = (qcList?: any[], ticketList?: any[]) => {
    const reports = Array.isArray(qcList) ? qcList : getCachedQcReportsSync();
    const tickets = Array.isArray(ticketList) ? ticketList : getCachedPerbaikanTicketsSync();

    let totalRep = 0;
    let rejectRep = 0;
    if (Array.isArray(reports)) {
      totalRep = reports.length;
      for (let i = 0; i < reports.length; i++) {
        const r = reports[i];
        if (r && (r.status === 'REJECT' || Number(r.qty_reject) > 0)) {
          rejectRep++;
        }
      }
    }

    let cuci = 0;
    let permak = 0;
    let defect = 0;
    if (Array.isArray(tickets)) {
      for (let i = 0; i < tickets.length; i++) {
        const t = tickets[i];
        if (!t) continue;
        if (t.tahap === 'CUCI') cuci++;
        else if (t.tahap === 'PERMAK') permak++;
        else if (t.tahap === 'DEFECT') defect++;
      }
    }

    setStats({
      riwayatTotal: totalRep,
      riwayatReject: rejectRep,
      perbaikan: cuci + permak,
      defect,
    });
  };

  useEffect(() => {
    // 1. Pastikan localStorage lama yang penuh Base64 langsung dibersihkan & hitung dari memori ringan
    ensureLightweightQcStorage();
    recalculateStats();

    // 2. Event listeners untuk reaktivitas saat tab Riwayat atau Perbaikan memuat/mengubah data
    const handleQcUpdate = (e: any) => {
      const reports = Array.isArray(e?.detail?.reports) ? e.detail.reports : undefined;
      recalculateStats(reports, undefined);
    };

    const handleTicketUpdate = (e: any) => {
      const tickets = Array.isArray(e?.detail?.tickets) ? e.detail.tickets : undefined;
      recalculateStats(undefined, tickets);
    };

    window.addEventListener('wms_perbaikan_tickets_updated', handleTicketUpdate);
    window.addEventListener('wms_qc_reports_updated', handleQcUpdate);

    return () => {
      window.removeEventListener('wms_perbaikan_tickets_updated', handleTicketUpdate);
      window.removeEventListener('wms_qc_reports_updated', handleQcUpdate);
    };
  }, []);

  const handleNavigateToPerbaikan = (ticketNo?: string) => {
    setTargetSearchTicket(ticketNo);
    let targetSection: QcMainTab = 'riwayat_laporan';
    try {
      const list = getCachedPerbaikanTicketsSync();
      if (list.length > 0 && ticketNo) {
        const found = list.find((t: any) => t.ticket_no === ticketNo);
        if (found) {
          if (found.tahap === 'CUCI' || found.tahap === 'PERMAK') {
            targetSection = 'perbaikan';
          } else if (found.tahap === 'DEFECT' || found.tahap?.startsWith('SELESAI')) {
            targetSection = 'acc_defect';
          }
        }
      }
    } catch {}
    setActiveTab(targetSection);
  };

  const handleRejectCreated = (newTicket: PerbaikanTicket) => {
    setTargetSearchTicket(newTicket.ticket_no);
    if (newTicket.tahap === 'CUCI' || newTicket.tahap === 'PERMAK') {
      setActiveTab('perbaikan');
    } else if (newTicket.tahap === 'DEFECT') {
      setActiveTab('acc_defect');
    } else {
      setActiveTab('riwayat_laporan');
    }
  };

  return (
    <div className="space-y-3 pb-12">
      {/* 4 Tabs Laporan QC (Unified Capsule Bar) */}
      <MobileExpandingTabs<QcMainTab>
        ariaLabel="Tab Quality Control"
        activeId={activeTab}
        onChange={(id) => {
          setActiveTab(id);
          setTargetSearchTicket(undefined);
        }}
        expandOnMobile={false}
        items={[
          {
            id: 'form_laporan',
            label: 'Form Laporan',
            shortLabel: 'Form',
            icon: ClipboardCheck,
            buttonId: 'tab-qc-form-laporan',
          },
          {
            id: 'riwayat_laporan',
            label: 'Riwayat Laporan',
            shortLabel: 'Riwayat',
            icon: Layers,
            badge: stats.riwayatTotal > 0 ? stats.riwayatTotal : undefined,
            buttonId: 'tab-qc-riwayat-laporan',
          },
          {
            id: 'perbaikan',
            label: 'Perbaikan',
            icon: Scissors,
            badge: stats.perbaikan > 0 ? stats.perbaikan : undefined,
            buttonId: 'tab-qc-perbaikan',
          },
          {
            id: 'acc_defect',
            label: 'ACC Defect',
            shortLabel: 'Defect',
            icon: Tag,
            badge: stats.defect > 0 ? stats.defect : undefined,
            buttonId: 'tab-qc-defect',
          },
        ]}
      />

      {/* 3. Render Active Submodule */}
      {activeTab === 'form_laporan' && (
        <LaporanQcView
          session={session}
          productCatalog={productCatalog}
          onShowToast={onShowToast}
          viewMode="form_only"
          onNavigateToRiwayat={() => setActiveTab('riwayat_laporan')}
          onNavigateToPerbaikan={handleNavigateToPerbaikan}
          onRejectCreated={handleRejectCreated}
        />
      )}

      {activeTab === 'riwayat_laporan' && (
        <LaporanQcView
          session={session}
          productCatalog={productCatalog}
          onShowToast={onShowToast}
          viewMode="riwayat_only"
          onNavigateToPerbaikan={handleNavigateToPerbaikan}
          onRejectCreated={handleRejectCreated}
        />
      )}

      {(activeTab === 'perbaikan' || activeTab === 'acc_defect') && (
        <PerbaikanView
          session={session}
          productCatalog={productCatalog}
          onShowToast={onShowToast}
          initialSearchQuery={targetSearchTicket}
          activeSection={activeTab === 'perbaikan' ? 'perbaikan' : 'defect'}
          onNavigateSection={(sec) => {
            if (sec === 'defect') setActiveTab('acc_defect');
            else if (sec === 'perbaikan') setActiveTab('perbaikan');
            else setActiveTab('riwayat_laporan');
            setTargetSearchTicket(undefined);
          }}
          onRejectCreated={handleRejectCreated}
        />
      )}
    </div>
  );
};
