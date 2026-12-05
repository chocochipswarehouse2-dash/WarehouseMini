export const WMS_PRINT_CLAIM_EVENT = 'wms_print_claim_session';

/**
 * Klaim sesi cetak aktif agar tab/halaman lain yang di-keep-alive segera
 * mengosongkan printPayload & melepas <style>@page { size: 100mm 150mm }</style>
 * yang berpotensi membajak dokumen A4 (terutama di Firefox & Multi-Tab Keep-Alive).
 */
export function claimPrintSession(source: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(WMS_PRINT_CLAIM_EVENT, { detail: { source } }));
  } catch {
    // ignore
  }
}

export function subscribePrintSessionClaim(
  source: string,
  onOtherClaimed: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const customEv = ev as CustomEvent<{ source?: string }>;
    if (customEv?.detail?.source && customEv.detail.source !== source) {
      onOtherClaimed();
    }
  };
  window.addEventListener(WMS_PRINT_CLAIM_EVENT, handler);
  return () => window.removeEventListener(WMS_PRINT_CLAIM_EVENT, handler);
}

/**
 * Standar CSS cetak A4 Portrait untuk Lembar Ceklis Admin, SJ Picking A4,
 * Surat Jalan Serah Terima Kurir, dan Ringkasan Pesanan (tahan bocor A6 & Firefox clipping).
 */
export const A4_PRINT_PAGE_STYLE = `
  @media print {
    @page {
      size: A4 portrait;
      margin: 6mm;
    }
    html, body, #root, #root > div, main {
      width: 100% !important;
      min-width: 0 !important;
      max-width: none !important;
      min-height: 0 !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
      color: #000000 !important;
    }
  }
`;
