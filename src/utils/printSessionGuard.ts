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

export interface CourierPrintColorStyle {
  color: string;
  fontWeight: number;
  WebkitPrintColorAdjust: 'exact';
  printColorAdjust: 'exact';
}

const FALLBACK_COURIER_PALETTE = [
  '#0e7490', // Cyan Tua
  '#a16207', // Amber/Mustard Tua
  '#9a3412', // Terracotta Tua
  '#155e75', // Slate-Teal Tua
  '#4d7c0f', // Olive Hijau Tua
  '#6d28d9', // Violet Tua
];

/**
 * Menentukan warna font cetak kontras tinggi berdasarkan grup & nama ekspedisi
 * agar admin ceklis mudah membedakan Instan, Same Day, JNE, SPX, J&T, SiCepat, AnterAja, Ninja, dll.
 */
export function getCourierPrintColorStyle(
  courierGroup?: string,
  courierName?: string
): CourierPrintColorStyle {
  const grp = String(courierGroup || '').trim().toUpperCase();
  const name = String(courierName || '').trim().toLowerCase();
  const combined = `${grp} ${name}`;

  let color = '#334155';
  if (grp === 'INSTAN' || combined.includes('instan')) {
    color = '#b91c1c'; // Merah Tua — Instan Prioritas
  } else if (grp === 'SAMEDAY' || combined.includes('sameday') || combined.includes('same day')) {
    color = '#c2410c'; // Oranye Tua — Same Day
  } else if (grp === 'JNE' || name.includes('jne')) {
    color = '#047857'; // Hijau Tua — JNE
  } else if (
    grp === 'SPX_STANDARD' ||
    name.includes('spx') ||
    name.includes('shopee express')
  ) {
    color = '#1d4ed8'; // Biru Royal — SPX
  } else if (name.includes('j&t') || name.includes('jnt')) {
    color = '#7e22ce'; // Ungu Tua — J&T
  } else if (name.includes('sicepat') || name.includes('si cepat')) {
    color = '#0f766e'; // Teal Tua — SiCepat
  } else if (name.includes('anteraja')) {
    color = '#be185d'; // Magenta Tua — AnterAja
  } else if (name.includes('ninja') || name.includes('id express') || name.includes('idx')) {
    color = '#4338ca'; // Indigo Tua — Ninja / ID Express
  } else if (name.includes('paxel')) {
    color = '#6d28d9'; // Violet Tua — Paxel
  } else if (name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    }
    color = FALLBACK_COURIER_PALETTE[hash % FALLBACK_COURIER_PALETTE.length];
  }

  return {
    color,
    fontWeight: 800,
    WebkitPrintColorAdjust: 'exact',
    printColorAdjust: 'exact',
  };
}

/**
 * Standar CSS cetak A4 Portrait untuk Lembar Ceklis Admin, SJ Picking A4,
 * Surat Jalan Serah Terima Kurir, dan Ringkasan Pesanan (tahan bocor A6 & Firefox clipping).
 * Memakai @page margin seragam 10mm 8mm di semua halaman + pengulangan header tabel.
 */
export const A4_PRINT_PAGE_STYLE = `
  @media print {
    @page {
      size: A4 portrait;
      margin: 10mm 8mm;
    }
    @page wms-a4-page {
      size: A4 portrait;
      margin: 10mm 8mm;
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
    .wms-a4-print-root {
      page: wms-a4-page;
      width: 100% !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .wms-a4-print-root table {
      border-collapse: collapse !important;
      width: 100% !important;
    }
    .wms-a4-print-root thead {
      display: table-header-group !important;
    }
    .wms-a4-print-root tfoot {
      display: table-footer-group !important;
    }
    .wms-a4-print-root tr {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .wms-a4-print-root tbody.wms-order-keep-together {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .wms-a4-print-root .wms-print-page-break {
      break-before: page !important;
      page-break-before: always !important;
    }
  }
`;
