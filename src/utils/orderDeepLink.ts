import { UserSession } from '../types';
import { canAccessPage, isStoreAccountSession } from '../services/permissions';
import { canAccessUnifiedAllOrdersTab } from '../services/unifiedOrdersService';
import type { StoreServiceSubTab } from '../services/storeServicesHubService';

export interface StoreServiceNavigationTarget {
  subTab: StoreServiceSubTab;
  query: string;
}

export interface ChatReferenceRouteResult {
  handled: boolean;
  label: string;
}

/**
 * Normalizes an order / ticket / SJ code by stripping leading `#` and surrounding punctuation.
 */
export function normalizeChatReferenceCode(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/^[([{]+|[)\]}.,;:!?]+$/g, '')
    .trim();
}

/**
 * Resolves whether a token looks like a clickable WMS Order / Ticket ID inside chat message text.
 */
export function isInlineClickableOrderToken(rawToken: string): boolean {
  const clean = normalizeChatReferenceCode(rawToken).toUpperCase();
  if (!clean || clean.length < 6) return false;
  return (
    /^BRC-\d{6}-\d{2,5}$/.test(clean) ||
    /^RQS-\d{6}-\d{2,5}$/.test(clean) ||
    /^BUY-\d{6}-\d{2,5}$/.test(clean) ||
    /^RTR-[A-Z0-9-]{4,}$/.test(clean) ||
    /^MS[A-Z0-9]{2,}-[A-Z0-9-]{3,}$/.test(clean) ||
    /^AR-[A-Z0-9-]{4,}$/.test(clean) ||
    /^ALT-[A-Z0-9-]{3,}$/.test(clean) ||
    /^REP-[A-Z0-9-]{4,}$/.test(clean) ||
    /^IRQ-\d{6}-\d{3,5}(?:-T\d+)?$/.test(clean) ||
    /^REQ-\d{6}-\d{3,5}$/.test(clean)
  );
}

function dispatchStoreServiceTarget(subTab: StoreServiceSubTab, query: string): void {
  if (typeof window === 'undefined') return;
  const cleanQuery = normalizeChatReferenceCode(query);
  const storeSvcTarget: StoreServiceNavigationTarget = {
    subTab,
    query: cleanQuery,
  };
  const pesananTarget = {
    tab: 'manual_shipment',
    subTab: 'manual_shipment',
    manualSubTab: 'store_services',
    storeServiceSubTab: subTab,
    orderId: cleanQuery,
  };

  (window as any).__wms_pending_store_service_target = storeSvcTarget;
  (window as any).__wms_pending_pesanan_target = pesananTarget;

  window.dispatchEvent(
    new CustomEvent('wms_navigate_page', {
      detail: {
        page: 'pesanan_saya',
        ...pesananTarget,
      },
    })
  );
  window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: pesananTarget }));
  window.dispatchEvent(new CustomEvent('wms_open_store_service_target', { detail: storeSvcTarget }));

  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: pesananTarget }));
    window.dispatchEvent(new CustomEvent('wms_open_store_service_target', { detail: storeSvcTarget }));
  }, 160);
}

/**
 * Navigates directly to the exact WMS page, tab, sub-tab, and search filter for any
 * ORDER / SJ / SKU reference clicked inside Live Chat (both full page & floating drawer).
 * Strictly respects role isolation (`isStoreAccountSession` & `canAccessPage`).
 */
export function navigateFromChatReference(params: {
  type: 'ORDER' | 'SJ' | 'SKU' | 'RETUR';
  code: string;
  session: UserSession | null;
  messageText?: string;
  onQuickSearchContext?: (code: string) => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}): ChatReferenceRouteResult {
  const cleanCode = normalizeChatReferenceCode(params.code);
  if (!cleanCode || typeof window === 'undefined') {
    return { handled: false, label: '' };
  }

  const upper = cleanCode.toUpperCase();
  const isStoreUser = isStoreAccountSession(params.session);

  // 0. Explicit RETUR Reference
  if (params.type === 'RETUR') {
    if (!isStoreUser && canAccessPage(params.session, 'pusat_resolusi')) {
      const returTarget = { orderId: cleanCode };
      (window as any).__wms_pending_retur_rekap_target = returTarget;
      window.dispatchEvent(
        new CustomEvent('wms_navigate_page', {
          detail: { page: 'pusat_resolusi' },
        })
      );
      window.dispatchEvent(new CustomEvent('wms_open_resolusi_tab', { detail: { tab: 'retur' } }));
      window.dispatchEvent(new CustomEvent('wms_open_retur_rekap_target', { detail: returTarget }));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('wms_open_resolusi_tab', { detail: { tab: 'retur' } }));
        window.dispatchEvent(new CustomEvent('wms_open_retur_rekap_target', { detail: returTarget }));
      }, 160);
      return { handled: true, label: `Retur Barang (${cleanCode})` };
    }
  }

  // 1. SKU Reference
  if (params.type === 'SKU') {
    if (!isStoreUser && canAccessPage(params.session, 'inventory')) {
      if (params.onQuickSearchContext) {
        params.onQuickSearchContext(cleanCode);
        return { handled: true, label: `Inventory (${cleanCode})` };
      }
      window.dispatchEvent(
        new CustomEvent('wms_navigate_page', {
          detail: { page: 'inventory' },
        })
      );
      return { handled: true, label: `Inventory (${cleanCode})` };
    }
    try {
      void navigator.clipboard.writeText(cleanCode);
      params.onNotify?.(`SKU ${cleanCode} disalin.`, 'info');
    } catch {}
    return { handled: true, label: cleanCode };
  }

  // 2. SJ Reference
  if (params.type === 'SJ') {
    const msgUpper = String(params.messageText || '').toUpperCase();
    const isStoreSjReport =
      isStoreUser ||
      msgUpper.includes('PENGECEKAN SURAT JALAN STORE') ||
      msgUpper.includes('CEK SJ STORE');

    if (isStoreSjReport) {
      dispatchStoreServiceTarget('cek_sj', cleanCode);
      return { handled: true, label: `Cek Surat Jalan Store (${cleanCode})` };
    }

    if (msgUpper.includes('DEALPOS') || msgUpper.includes('ORDER ID')) {
      const pesananTarget = {
        tab: 'manual_shipment',
        subTab: 'manual_shipment',
        manualSubTab: 'rekap',
        orderId: cleanCode,
      };
      (window as any).__wms_pending_pesanan_target = pesananTarget;
      window.dispatchEvent(
        new CustomEvent('wms_navigate_page', {
          detail: { page: 'pesanan_saya', ...pesananTarget },
        })
      );
      window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: pesananTarget }));
      return { handled: true, label: `Rekap Pesanan (${cleanCode})` };
    }

    if (!isStoreUser && canAccessPage(params.session, 'pengiriman')) {
      window.dispatchEvent(
        new CustomEvent('wms_navigate_page', {
          detail: { page: 'pengiriman' },
        })
      );
      return { handled: true, label: `Pengiriman (${cleanCode})` };
    }

    dispatchStoreServiceTarget('cek_sj', cleanCode);
    return { handled: true, label: `Cek Surat Jalan (${cleanCode})` };
  }

  // 3. ORDER / Ticket Reference
  // 3a. Layanan Store: Permintaan Barcode Pengganti (BRC-...)
  if (upper.startsWith('BRC-')) {
    dispatchStoreServiceTarget('barcode', cleanCode);
    return { handled: true, label: `Request Barcode (${cleanCode})` };
  }

  // 3b. Layanan Store: Request Produk ke Store (RQS-...)
  if (upper.startsWith('RQS-')) {
    dispatchStoreServiceTarget('request_produk', cleanCode);
    return { handled: true, label: `Request Produk Store (${cleanCode})` };
  }

  // 3c. Layanan Store: Buying Staff (BUY-...)
  if (upper.startsWith('BUY-')) {
    dispatchStoreServiceTarget('buying_staff', cleanCode);
    return { handled: true, label: `Buying Staff (${cleanCode})` };
  }

  // 3d. Pusat Resolusi: Retur Barang (RTR-...)
  if (upper.startsWith('RTR-')) {
    if (!isStoreUser && canAccessPage(params.session, 'pusat_resolusi')) {
      const returTarget = { orderId: cleanCode };
      (window as any).__wms_pending_retur_rekap_target = returTarget;
      window.dispatchEvent(
        new CustomEvent('wms_navigate_page', {
          detail: { page: 'pusat_resolusi' },
        })
      );
      window.dispatchEvent(new CustomEvent('wms_open_resolusi_tab', { detail: { tab: 'retur' } }));
      window.dispatchEvent(new CustomEvent('wms_open_retur_rekap_target', { detail: returTarget }));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('wms_open_resolusi_tab', { detail: { tab: 'retur' } }));
        window.dispatchEvent(new CustomEvent('wms_open_retur_rekap_target', { detail: returTarget }));
      }, 160);
      return { handled: true, label: `Retur Barang (${cleanCode})` };
    }
  }

  // 3d-2. Internal Request (IRQ-... / REQ-...)
  if (upper.startsWith('IRQ-') || upper.startsWith('REQ-')) {
    const internalTarget = {
      tab: 'internal_request',
      subTab: 'internal_request',
      orderId: cleanCode,
    };
    (window as any).__wms_pending_pesanan_target = internalTarget;
    window.dispatchEvent(
      new CustomEvent('wms_navigate_page', {
        detail: { page: 'pesanan_saya', ...internalTarget },
      })
    );
    window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: internalTarget }));
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: internalTarget }));
    }, 160);
    return { handled: true, label: `Internal Request (${cleanCode})` };
  }

  // 3e. Manual Shipment & Alteration / Repair (MS..., AR-..., ALT-..., REP-...)
  const isManualOrAlter =
    upper.startsWith('MS') ||
    upper.startsWith('AR-') ||
    upper.startsWith('ALT-') ||
    upper.startsWith('REP-') ||
    isStoreUser;

  if (isManualOrAlter || !canAccessUnifiedAllOrdersTab(params.session)) {
    const pesananTarget = {
      tab: 'manual_shipment',
      subTab: 'manual_shipment',
      manualSubTab: 'rekap',
      stageTab: 'semua',
      orderId: cleanCode,
    };
    (window as any).__wms_pending_pesanan_target = pesananTarget;
    window.dispatchEvent(
      new CustomEvent('wms_navigate_page', {
        detail: { page: 'pesanan_saya', ...pesananTarget },
      })
    );
    window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: pesananTarget }));
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: pesananTarget }));
    }, 160);
    return { handled: true, label: `Rekap Pesanan (${cleanCode})` };
  }

  // 3f. Non-Store multi-channel order ID (Shopee, TikTok, Website, WooCommerce, IG Live) -> Semua Pesanan
  const unifiedTarget = {
    tab: 'all_orders',
    subTab: 'all_orders',
    orderId: cleanCode,
  };
  (window as any).__wms_pending_pesanan_target = unifiedTarget;
  window.dispatchEvent(
    new CustomEvent('wms_navigate_page', {
      detail: { page: 'pesanan_saya', ...unifiedTarget },
    })
  );
  window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: unifiedTarget }));
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('wms_open_pesanan_target', { detail: unifiedTarget }));
  }, 160);
  return { handled: true, label: `Semua Pesanan (${cleanCode})` };
}
