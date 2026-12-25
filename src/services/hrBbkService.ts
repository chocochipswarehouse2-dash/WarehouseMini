import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { getSystemDocs, saveSystemDoc } from './supabase';

export const HR_BANK_ACCOUNTS_DOC_ID = 'hr_karyawan_bank_accounts_v1';
export const HR_BBK_CONFIG_DOC_ID = 'hr_bbk_company_config_v1';

export interface KaryawanBankInfo {
  bank_name: string;
  no_rekening: string;
  nama_rekening?: string;
  updated_at?: string;
}

export interface BbkCompanyConfig {
  companyAddressLines: string[];
  defaultPemohonName: string;
  defaultBankLabel: string;
  pemohonSignatureDataUrl?: string;
}

export const DEFAULT_BBK_COMPANY_CONFIG: BbkCompanyConfig = {
  companyAddressLines: [
    'Ruko Sedayu Square Blok F No. 35',
    'Kamal, Cengkareng,',
    'Jakarta Barat',
  ],
  defaultPemohonName: '',
  defaultBankLabel: 'BCA',
  pemohonSignatureDataUrl: '',
};

export interface BbkLemburDetailItem {
  nik: string;
  nama: string;
  tanggal: string; // YYYY-MM-DD
  jam_mulai: string;
  jam_selesai: string;
  keterangan: string;
  durasi_jam: number;
}

export interface BbkLineItem {
  nik: string;
  nama: string;
  divisi?: string;
  jabatan?: string;
  bank_name: string;
  no_rekening: string;
  nama_rekening?: string;
  no_akun?: string;
  pph: number;
  subtotal: number;
  // Rincian perhitungan gaji (untuk lampiran Surat Pengajuan & Perhitungan Gaji per Divisi)
  regHadir?: number;
  tidakHadir?: number;
  libur?: number;
  sabtuHadir?: number;
  rateLembur?: number;
  totalHariDibayar?: number;
  totalJadwalKerja?: number;
  gajiPokok?: number;
  tunjangan?: number;
  totalJamLembur?: number;
  uangLembur?: number;
  totalPendapatanKotor?: number;
  potonganTidakHadir?: number;
  potonganCutiIzinSakit?: number;
  potonganTidakAbsenPulang?: number;
  potonganTerlambat?: number;
  potonganKasbon?: number;
  totalPotongan?: number;
  keteranganRincian?: string;
}

export interface BbkExportPayload {
  titleFilePrefix?: string;
  periodLabel?: string;
  periodRangeLabel?: string;
  periodStartDate?: string; // YYYY-MM-DD
  periodEndDate?: string; // YYYY-MM-DD
  perihal?: string;
  divisiSignatureLabel?: string;
  includeRincianAttachment?: boolean;
  lemburItems?: BbkLemburDetailItem[];
  noBbk?: string;
  tanggal: string; // YYYY-MM-DD
  jatuhTempo: string; // YYYY-MM-DD
  namaVendor?: string;
  noInvoice?: string;
  noNpwpKtp?: string;
  contactPerson?: string;
  bankTujuan?: string;
  noRekeningHeader?: string;
  namaRekeningTujuanHeader?: string;
  keteranganBaris1: string;
  keteranganBaris2: string;
  pemohonName: string;
  pemohonSignatureDataUrl?: string;
  companyAddressLines?: string[];
  items: BbkLineItem[];
}

// 60s SWR memory cache (0 extra egress)
let bankMapCache: Record<string, KaryawanBankInfo> | null = null;
let bankMapLastFetch = 0;
let bankMapInFlight: Promise<Record<string, KaryawanBankInfo>> | null = null;

let bbkConfigCache: BbkCompanyConfig | null = null;
let bbkConfigLastFetch = 0;

function safeParseJson<T>(raw?: string | null, fallback?: T): T {
  if (!raw) return fallback as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback as T;
  }
}

export function invalidateKaryawanBankMapCache(): void {
  bankMapCache = null;
  bankMapLastFetch = 0;
}

/**
 * Ambil map nomor rekening karyawan (key: NIK uppercase) dari Supabase wms_system_docs.
 * Hanya dipanggil untuk role yang berizin melihat payroll (`canViewHrSalary`).
 */
export async function fetchKaryawanBankMap(
  forceRefresh = false
): Promise<Record<string, KaryawanBankInfo>> {
  if (!forceRefresh && bankMapCache && Date.now() - bankMapLastFetch < 60 * 1000) {
    return bankMapCache;
  }
  if (!forceRefresh && bankMapInFlight) {
    return bankMapInFlight;
  }

  const promise = (async () => {
    try {
      const docs = await getSystemDocs(HR_BANK_ACCOUNTS_DOC_ID, forceRefresh);
      const raw = docs?.[0]?.content;
      const parsed = safeParseJson<{ accounts?: Record<string, KaryawanBankInfo> }>(raw, {
        accounts: {},
      });
      const map = parsed?.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {};
      bankMapCache = map;
      bankMapLastFetch = Date.now();
      return map;
    } catch (err) {
      console.warn('fetchKaryawanBankMap error:', err);
      return bankMapCache || {};
    } finally {
      bankMapInFlight = null;
    }
  })();

  bankMapInFlight = promise;
  return promise;
}

/**
 * Simpan/perbarui informasi rekening bank 1 karyawan ke Supabase.
 */
export async function upsertKaryawanBankInfo(
  nik: string,
  info: { bank_name?: string; no_rekening?: string; nama_rekening?: string },
  updatedBy = 'HR'
): Promise<Record<string, KaryawanBankInfo>> {
  const nikKey = String(nik || '').trim().toUpperCase();
  if (!nikKey) return bankMapCache || {};

  const current = await fetchKaryawanBankMap(true);
  const next: Record<string, KaryawanBankInfo> = { ...current };
  const cleanedRek = String(info.no_rekening || '').trim();
  const cleanedBank = String(info.bank_name || '').trim() || 'BCA';
  const cleanedNamaRek = String(info.nama_rekening || '').trim();

  if (!cleanedRek && !cleanedNamaRek) {
    delete next[nikKey];
  } else {
    next[nikKey] = {
      bank_name: cleanedBank,
      no_rekening: cleanedRek,
      nama_rekening: cleanedNamaRek || undefined,
      updated_at: new Date().toISOString(),
    };
  }

  const nowIso = new Date().toISOString();
  await saveSystemDoc({
    section_id: HR_BANK_ACCOUNTS_DOC_ID,
    content: JSON.stringify({ accounts: next }),
    updated_by: updatedBy,
    updated_at: nowIso,
  });

  bankMapCache = next;
  bankMapLastFetch = Date.now();
  return next;
}

/**
 * Ambil konfigurasi default BBK (alamat kantor, pemohon, opsional tanda tangan).
 */
export async function fetchBbkCompanyConfig(forceRefresh = false): Promise<BbkCompanyConfig> {
  if (!forceRefresh && bbkConfigCache && Date.now() - bbkConfigLastFetch < 120 * 1000) {
    return bbkConfigCache;
  }
  try {
    const docs = await getSystemDocs(HR_BBK_CONFIG_DOC_ID, forceRefresh);
    const raw = docs?.[0]?.content;
    const parsed = safeParseJson<Partial<BbkCompanyConfig>>(raw, {});
    const merged: BbkCompanyConfig = {
      companyAddressLines:
        Array.isArray(parsed.companyAddressLines) && parsed.companyAddressLines.length > 0
          ? parsed.companyAddressLines
          : DEFAULT_BBK_COMPANY_CONFIG.companyAddressLines,
      defaultPemohonName: parsed.defaultPemohonName || '',
      defaultBankLabel: parsed.defaultBankLabel || 'BCA',
      pemohonSignatureDataUrl: parsed.pemohonSignatureDataUrl || '',
    };
    bbkConfigCache = merged;
    bbkConfigLastFetch = Date.now();
    return merged;
  } catch {
    return bbkConfigCache || DEFAULT_BBK_COMPANY_CONFIG;
  }
}

export async function saveBbkCompanyConfig(
  config: BbkCompanyConfig,
  updatedBy = 'HR'
): Promise<void> {
  const nowIso = new Date().toISOString();
  await saveSystemDoc({
    section_id: HR_BBK_CONFIG_DOC_ID,
    content: JSON.stringify(config),
    updated_by: updatedBy,
    updated_at: nowIso,
  });
  bbkConfigCache = config;
  bbkConfigLastFetch = Date.now();
}

function formatDateSlash(isoDate: string): string {
  const raw = String(isoDate || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw || '-';
  const d = Number(match[3]);
  const m = Number(match[2]);
  const y = match[1];
  return `${d}/${m}/${y}`;
}

function formatDateSlashPadded(isoDate: string): string {
  const raw = String(isoDate || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw || '-';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

const ID_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatDateIndonesianLong(isoDate: string): string {
  const raw = String(isoDate || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw || '-';
  const d = match[3];
  const mIdx = Number(match[2]) - 1;
  const y = match[1];
  return `${d} ${ID_MONTHS[mIdx] || match[2]} ${y}`;
}

function formatDateIndonesianNoPad(isoDate: string): string {
  const raw = String(isoDate || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw || '-';
  const d = Number(match[3]);
  const mIdx = Number(match[2]) - 1;
  const y = match[1];
  return `${d} ${ID_MONTHS[mIdx] || match[2]} ${y}`;
}

function getPeriodCalendarDays(startIso?: string, endIso?: string): number {
  if (!startIso || !endIso) return 30;
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 30;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1);
}

function formatDashNumber(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  return n === 0 ? '-' : n.toLocaleString('en-US');
}

function formatDashHours(hours: number): string {
  const n = Number(hours) || 0;
  if (n <= 0) return '-';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function formatAccountingNumber(amount: number): string {
  return Math.round(Number(amount) || 0).toLocaleString('en-US');
}

function sanitizeFileSegment(text: string): string {
  return String(text || '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * Generate & unduh PDF Bukti Bank Keluar (BBK) sesuai format baku pengajuan ke Finance.
 */
export function exportPayrollBbkToPdf(payload: BbkExportPayload): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth(); // 297
  const pageH = doc.internal.pageSize.getHeight(); // 210
  const marginX = 12;
  const contentW = pageW - marginX * 2; // 273

  const addressLines =
    payload.companyAddressLines && payload.companyAddressLines.length > 0
      ? payload.companyAddressLines
      : DEFAULT_BBK_COMPANY_CONFIG.companyAddressLines;

  const rowCount = payload.items.length;
  // Adaptive single-page A4 Landscape (297x210mm) vertical rhythm so 1..24 employees fit cleanly on Page 1
  const topLineY = rowCount <= 9 ? 9.5 : rowCount <= 15 ? 8.0 : rowCount <= 20 ? 7.4 : 7.0;
  const addrStartY = rowCount <= 9 ? 15.0 : rowCount <= 15 ? 12.8 : rowCount <= 20 ? 11.8 : 11.2;
  const addrStep = rowCount <= 9 ? 4.2 : rowCount <= 15 ? 3.8 : rowCount <= 20 ? 3.5 : 3.3;
  const headerFontSize = rowCount <= 15 ? 9.2 : 8.6;
  const bannerH = rowCount <= 9 ? 7.8 : rowCount <= 15 ? 7.0 : rowCount <= 20 ? 6.4 : 6.0;
  const bannerFontSize = rowCount <= 15 ? 12.8 : 11.8;
  const metaFirstGap = rowCount <= 9 ? 12.8 : rowCount <= 15 ? 11.0 : rowCount <= 20 ? 10.0 : 9.4;
  const rowStep = rowCount <= 9 ? 6.2 : rowCount <= 15 ? 5.2 : rowCount <= 20 ? 4.6 : 4.3;
  const metaFontSize = rowCount <= 15 ? 9.0 : 8.4;
  const tableStartGap = rowCount <= 9 ? 4.5 : rowCount <= 15 ? 3.6 : 3.0;
  const tableFontSize =
    rowCount <= 9 ? 9.3 : rowCount <= 15 ? 8.8 : rowCount <= 20 ? 8.1 : rowCount <= 25 ? 7.5 : 8.5;
  const cellPadV =
    rowCount <= 9 ? 1.55 : rowCount <= 15 ? 1.15 : rowCount <= 20 ? 0.82 : rowCount <= 25 ? 0.58 : 1.05;
  const headPadV =
    rowCount <= 9 ? 1.6 : rowCount <= 15 ? 1.2 : rowCount <= 20 ? 0.95 : rowCount <= 25 ? 0.75 : 1.15;

  // Frame garis tipis atas (mengikuti cetakan formulir BBK Finance)
  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(0.35);
  doc.line(marginX, topLineY, pageW - marginX, topLineY);

  // Header kiri: Alamat perusahaan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(headerFontSize);
  doc.setTextColor(15, 15, 15);
  let yAddr = addrStartY;
  addressLines.forEach((line) => {
    doc.text(line, marginX + 1, yAddr);
    yAddr += addrStep;
  });

  // Header kanan: No BBK
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(headerFontSize);
  const noBbkLabelX = pageW - marginX - 72;
  doc.text('No BBK :', noBbkLabelX, addrStartY);
  if (payload.noBbk && payload.noBbk.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.text(payload.noBbk.trim(), noBbkLabelX + 18, addrStartY);
  } else {
    doc.text('.......................................', noBbkLabelX + 16, addrStartY);
  }

  // Banner abu-abu penuh: BUKTI BANK KELUAR (BBK)
  const bannerY = Math.max(yAddr + 0.6, addrStartY + addrStep * 3 + 0.4);
  doc.setFillColor(200, 200, 200);
  doc.rect(marginX, bannerY, contentW, bannerH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(bannerFontSize);
  doc.setTextColor(15, 15, 15);
  doc.text('BUKTI BANK KELUAR (BBK)', pageW / 2, bannerY + bannerH * 0.71, { align: 'center' });

  // Grid informasi 2 kolom
  const leftLabelX = marginX + 1;
  const leftColonX = marginX + 41;
  const leftValX = marginX + 45;
  const leftValEndX = marginX + 123;

  const rightLabelX = marginX + 125;
  const rightValX = marginX + 177;
  const rightValEndX = pageW - marginX - 2;

  const distinctBanks = Array.from(
    new Set(payload.items.map((it) => (it.bank_name || 'BCA').trim().toUpperCase()).filter(Boolean))
  );
  const singleItem = payload.items.length === 1 ? payload.items[0] : null;
  const resolvedBankTujuan =
    payload.bankTujuan?.trim() ||
    (singleItem ? singleItem.bank_name || 'BCA' : 'Terlampir');
  const resolvedNoRekHeader =
    payload.noRekeningHeader?.trim() ||
    (singleItem ? singleItem.no_rekening || '-' : 'Terlampir');
  const resolvedNamaRekHeader =
    payload.namaRekeningTujuanHeader?.trim() ||
    (singleItem ? singleItem.nama_rekening || singleItem.nama : 'Terlampir');

  const drawFieldRow = (
    y: number,
    leftLabel: string | null,
    leftValue: string,
    rightLabel: string,
    rightValue: string
  ) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(metaFontSize);
    doc.setTextColor(15, 15, 15);
    doc.setDrawColor(40, 40, 40);
    doc.setLineWidth(0.3);

    if (leftLabel) {
      doc.text(leftLabel, leftLabelX, y);
      doc.text(':', leftColonX, y);
      if (leftValue) {
        doc.text(leftValue, leftValX + 1, y);
      }
      doc.line(leftValX, y + 1.2, leftValEndX, y + 1.2);
    }

    doc.text(rightLabel, rightLabelX, y);
    if (rightValue) {
      doc.text(rightValue, rightValX + 1, y);
    }
    doc.line(rightValX, y + 1.2, rightValEndX, y + 1.2);
  };

  let curY = bannerY + metaFirstGap;
  drawFieldRow(curY, 'Tanggal', formatDateSlashPadded(payload.tanggal), 'Jatuh Tempo', formatDateSlash(payload.jatuhTempo));
  curY += rowStep;
  drawFieldRow(curY, 'Nama Vendor', payload.namaVendor || '', 'No Invoice', payload.noInvoice || '');
  curY += rowStep;
  drawFieldRow(curY, 'No NPWP/KTP', payload.noNpwpKtp || '', 'Bank Tujuan', resolvedBankTujuan);
  curY += rowStep;
  drawFieldRow(curY, 'Contact Person', payload.contactPerson || '', 'No Rekening', resolvedNoRekHeader);
  curY += rowStep;
  drawFieldRow(curY, null, '', 'Nama Rekening Tujuan', resolvedNamaRekHeader);

  // Tabel Rincian Pembayaran (5 kolom)
  const bankColLabel =
    distinctBanks.length === 1 ? `No Rekening (${distinctBanks[0]})` : 'No Rekening';

  const totalPph = payload.items.reduce((sum, it) => sum + (Number(it.pph) || 0), 0);
  const grandTotal = payload.items.reduce((sum, it) => sum + Math.round(Number(it.subtotal) || 0), 0);

  const tableBody: any[][] = payload.items.map((it) => {
    const bankUpper = (it.bank_name || 'BCA').trim().toUpperCase();
    const hasDiffHolder =
      Boolean(it.nama_rekening?.trim()) &&
      it.nama_rekening!.trim().toLowerCase() !== it.nama.trim().toLowerCase();
    const baseRek =
      distinctBanks.length > 1 && it.no_rekening
        ? `${bankUpper} - ${it.no_rekening}`
        : it.no_rekening || '-';
    const rekText = hasDiffHolder && it.no_rekening ? `${baseRek} (${it.nama_rekening!.trim()})` : baseRek;

    return [
      it.no_akun || '',
      it.nama,
      rekText,
      it.pph > 0 ? formatAccountingNumber(it.pph) : '',
      {
        content: formatAccountingNumber(it.subtotal),
        rawSubtotal: it.subtotal,
      },
    ];
  });

  // Baris TOTAL
  tableBody.push([
    {
      content: 'TOTAL',
      colSpan: 4,
      styles: {
        halign: 'center',
        fontStyle: 'bold',
        fillColor: [255, 255, 255],
      },
    },
    {
      content: formatAccountingNumber(grandTotal),
      styles: {
        halign: 'right',
        fontStyle: 'bold',
      },
      isTotalRow: true,
    },
  ]);

  autoTable(doc, {
    startY: curY + tableStartGap,
    margin: { left: marginX, right: marginX, bottom: 7 },
    head: [['No Akun\n(diisi accounting)', 'Nama', bankColLabel, 'PPH', 'Subtotal']],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: tableFontSize,
      textColor: [15, 15, 15],
      lineColor: [30, 30, 30],
      lineWidth: 0.3,
      cellPadding: { top: cellPadV, right: 3, bottom: cellPadV, left: 3 },
      valign: 'middle',
    },
    headStyles: {
      fillColor: [217, 217, 217],
      textColor: [15, 15, 15],
      fontStyle: 'bold',
      halign: 'center',
      lineColor: [30, 30, 30],
      lineWidth: 0.35,
      cellPadding: { top: headPadV, right: 3, bottom: headPadV, left: 3 },
    },
    columnStyles: {
      0: { cellWidth: 42, halign: 'center' },
      1: { cellWidth: 74, halign: 'left' },
      2: { cellWidth: 68, halign: 'center' },
      3: { cellWidth: 44, halign: 'right' },
      4: { cellWidth: 45, halign: 'right' },
    },
    didDrawCell: (data) => {
      // Cetak simbol "Rp" rata kiri di kolom Subtotal (mengikuti format Excel accounting)
      if (data.section === 'body' && data.column.index === 4) {
        const isTotal = Boolean((data.cell.raw as any)?.isTotalRow);
        doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
        doc.setFontSize(tableFontSize);
        doc.setTextColor(15, 15, 15);
        const textY = data.cell.y + data.cell.height / 2 + tableFontSize * 0.125;
        doc.text('Rp', data.cell.x + 2.5, textY);
      }
      void totalPph;
    },
  });

  const finalTableY = (doc as any).lastAutoTable?.finalY || curY + 35;
  const remainingFooterH = pageH - 8.0 - finalTableY;
  const unscaledFooterTotalH = 50.3; // 3.8 + 7.2 + 5.8 + 8.6 + 16.6 + 8.3

  // Adaptively fit catatan + keterangan + blok TTD ke sisa ruang halaman 1 jika >= 34.5mm
  let footerScale = 1.0;
  let afterTableY = finalTableY + 3.8;
  if (remainingFooterH < 34.5) {
    doc.addPage('a4', 'landscape');
    afterTableY = 16;
    footerScale = 1.0;
  } else {
    footerScale = Math.min(1.0, Math.max(0.68, remainingFooterH / unscaledFooterTotalH));
    afterTableY = finalTableY + 3.8 * footerScale;
  }

  const footerFontSize = footerScale < 0.85 ? 8.6 : 9.2;

  // Catatan merah italic wajib sesuai format BBK
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(footerScale < 0.85 ? 7.8 : 8.3);
  doc.setTextColor(192, 0, 0);
  doc.text(
    '* Pengisian satu BBK hanya untuk akun yang berhubungan ( WAJIB diisi dengan detail dan jelas!!!)',
    marginX,
    afterTableY
  );

  // Keterangan Tambahan (2 baris bergaris bawah)
  const ketY = afterTableY + 7.2 * footerScale;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(footerFontSize);
  doc.setTextColor(15, 15, 15);
  doc.text('Keterangan Tambahan :', marginX + 1, ketY);

  const ketLineStartX = marginX + 44;
  const ketLineEndX = pageW - marginX - 2;
  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(0.3);

  // Baris 1 (biru gelap bold sesuai contoh)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(footerFontSize);
  doc.setTextColor(31, 78, 121);
  doc.text(payload.keteranganBaris1 || '', ketLineStartX + 1, ketY);
  doc.line(ketLineStartX, ketY + 1.3, ketLineEndX, ketY + 1.3);

  // Baris 2 (hitam normal)
  const ketY2 = ketY + 5.8 * footerScale;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(footerFontSize);
  doc.setTextColor(15, 15, 15);
  doc.text(payload.keteranganBaris2 || '', ketLineStartX + 1, ketY2);
  doc.line(ketLineStartX, ketY2 + 1.3, ketLineEndX, ketY2 + 1.3);

  // Blok 4 Tanda Tangan (Diajukan oleh | Disetujui | Dibayar | Dibukukan oleh)
  const sigTopY = ketY2 + 8.6 * footerScale;
  const sigColCenters = [
    marginX + 26, // Diajukan oleh / Pemohon
    marginX + 94, // Disetujui / DIR
    marginX + 201, // Dibayar / Finance
    marginX + 248, // Dibukukan oleh / Accounting
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(footerFontSize);
  doc.setTextColor(15, 15, 15);
  doc.text('Diajukan oleh :', sigColCenters[0], sigTopY, { align: 'center' });
  doc.text('Disetujui :', sigColCenters[1], sigTopY, { align: 'center' });
  doc.text('Dibayar :', sigColCenters[2], sigTopY, { align: 'center' });
  doc.text('Dibukukan oleh :', sigColCenters[3], sigTopY, { align: 'center' });

  // Opsional gambar TTD pemohon (jika diunggah)
  const sigImgW = 34 * Math.max(0.82, footerScale);
  const sigImgH = 14 * footerScale;
  if (payload.pemohonSignatureDataUrl && payload.pemohonSignatureDataUrl.startsWith('data:image/')) {
    try {
      const fmt = payload.pemohonSignatureDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(
        payload.pemohonSignatureDataUrl,
        fmt,
        sigColCenters[0] - sigImgW / 2,
        sigTopY + 1.1 * footerScale,
        sigImgW,
        sigImgH,
        undefined,
        'FAST'
      );
    } catch {
      // Abaikan jika gambar TTD tidak valid
    }
  }

  const sigNameY = sigTopY + 16.6 * footerScale;
  const sigDateOffset = 4.3 * footerScale;
  const sigLineOffset = 3.9 * footerScale;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(footerFontSize);
  if (payload.pemohonName && payload.pemohonName.trim()) {
    doc.text(payload.pemohonName.trim(), sigColCenters[0], sigNameY, { align: 'center' });
    doc.text(formatDateSlashPadded(payload.tanggal), sigColCenters[0], sigNameY + sigDateOffset, {
      align: 'center',
    });
  } else {
    doc.text('...........................', sigColCenters[0], sigNameY + sigLineOffset, { align: 'center' });
  }

  doc.text('...............................', sigColCenters[1], sigNameY + sigLineOffset, { align: 'center' });
  doc.text('...........................', sigColCenters[2], sigNameY + sigLineOffset, { align: 'center' });
  doc.text('.........................', sigColCenters[3], sigNameY + sigLineOffset, { align: 'center' });

  const sigRoleY = sigNameY + 8.3 * footerScale;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(footerFontSize);
  doc.text('Pemohon', sigColCenters[0], sigRoleY, { align: 'center' });
  doc.text('DIR', sigColCenters[1], sigRoleY, { align: 'center' });
  doc.text('Finance', sigColCenters[2], sigRoleY, { align: 'center' });
  doc.text('Accounting', sigColCenters[3], sigRoleY, { align: 'center' });

  // =========================================================================
  // HALAMAN 2+: SURAT PENGAJUAN, PERHITUNGAN GAJI PER DIVISI & RINCIAN LEMBUR (A4 PORTRAIT)
  // =========================================================================
  if (payload.includeRincianAttachment !== false) {
    doc.addPage('a4', 'portrait');
    const pW = doc.internal.pageSize.getWidth(); // 210
    const pH = doc.internal.pageSize.getHeight(); // 297
    const pMarginX = 11;
    const pContentW = pW - pMarginX * 2; // 188

    const perihalText = payload.perihal?.trim() || payload.keteranganBaris1?.trim() || 'Pembayaran Gaji Warehouse';
    const periodeBulanText = payload.periodLabel ? `Bulan ${payload.periodLabel}` : '';
    const startLong = payload.periodStartDate ? formatDateIndonesianNoPad(payload.periodStartDate) : '';
    const endLong = payload.periodEndDate ? formatDateIndonesianNoPad(payload.periodEndDate) : '';
    const totalDaysInPeriod = getPeriodCalendarDays(payload.periodStartDate, payload.periodEndDate);
    const monthNumber = payload.periodEndDate
      ? String(Number(payload.periodEndDate.slice(5, 7)))
      : '';

    // 1. Header Surat Pengajuan
    let curPY = 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 15, 15);
    doc.text('Tanggal', pMarginX, curPY);
    doc.text(':', pMarginX + 20, curPY);
    doc.setFont('helvetica', 'bold');
    doc.text(formatDateIndonesianNoPad(payload.tanggal), pMarginX + 24, curPY);

    curPY += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.text('Perihal', pMarginX, curPY);
    doc.text(':', pMarginX + 20, curPY);
    doc.setFont('helvetica', 'bold');
    doc.text(perihalText, pMarginX + 24, curPY);
    if (periodeBulanText) {
      curPY += 5;
      doc.text(periodeBulanText, pMarginX + 24, curPY);
    }

    curPY += 6.5;
    doc.setFont('helvetica', 'normal');
    doc.text('Dengan Hormat,', pMarginX, curPY);
    curPY += 5;
    const introRange =
      startLong && endLong
        ? ` terhitung absensi periode tanggal ${startLong} s/d ${endLong}.`
        : payload.periodRangeLabel
        ? ` terhitung absensi periode ${payload.periodRangeLabel}.`
        : '.';
    doc.text(`Berikut data pengajuan ${perihalText}${introRange}`, pMarginX, curPY);
    curPY += 5;
    doc.text('Datanya antara lain, sbb:', pMarginX, curPY);

    // 2. Kotak Perhitungan Gaji (Dikelompokkan per Divisi)
    const boxStartY = curPY + 4.5;
    const boxPadX = 3;
    const innerLeft = pMarginX + boxPadX;
    const innerW = pContentW - boxPadX * 2; // 182
    let innerY = boxStartY + 4;

    // Kelompokkan items per divisi (pertahankan urutan kemunculan)
    const divGroupOrder: string[] = [];
    const divGroups = new Map<string, BbkLineItem[]>();
    payload.items.forEach((it) => {
      const divName = (it.divisi || 'WAREHOUSE').trim().toUpperCase();
      if (!divGroups.has(divName)) {
        divGroupOrder.push(divName);
        divGroups.set(divName, []);
      }
      divGroups.get(divName)!.push(it);
    });

    const BLUE_HDR: [number, number, number] = [59, 113, 184];
    const GREEN_HDR: [number, number, number] = [0, 176, 80];
    const RED_HDR: [number, number, number] = [235, 0, 0];
    const LIGHT_GREEN: [number, number, number] = [235, 241, 222];
    const LIGHT_GRAY: [number, number, number] = [242, 242, 242];
    const LIGHT_BLUE: [number, number, number] = [217, 225, 242];

    const boxStartPage = doc.getNumberOfPages();

    divGroupOrder.forEach((divName, groupIdx) => {
      const groupItems = divGroups.get(divName) || [];
      if (groupIdx > 0) {
        innerY += 4.5;
      }

      if (innerY + 26 > pH - 18) {
        doc.addPage('a4', 'portrait');
        innerY = 16;
      }

      // Baris judul divisi (baris pertama menyertakan badge Bulan + angka periode)
      if (groupIdx === 0) {
        doc.setFillColor(...BLUE_HDR);
        doc.rect(innerLeft, innerY, 28, 6, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text('Bulan', innerLeft + 14, innerY + 4.1, { align: 'center' });

        doc.setDrawColor(60, 60, 60);
        doc.setLineWidth(0.25);
        doc.rect(innerLeft + 28, innerY, 10, 6);
        doc.setTextColor(15, 15, 15);
        doc.text(monthNumber || '-', innerLeft + 33, innerY + 4.1, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.text(String(totalDaysInPeriod), innerLeft + innerW - 1, innerY + 3, { align: 'right' });
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 15, 15);
      doc.text(`PERHITUNGAN GAJI ${divName}`, innerLeft + innerW / 2 + 12, innerY + 4.3, {
        align: 'center',
      });

      const sumReg = groupItems.reduce((s, it) => s + (it.regHadir ?? it.totalHariDibayar ?? 0), 0);
      const sumTidakHadir = groupItems.reduce((s, it) => s + (it.tidakHadir ?? 0), 0);
      const sumLibur = groupItems.reduce((s, it) => s + (it.libur ?? 0), 0);
      const sumSabtu = groupItems.reduce((s, it) => s + (it.sabtuHadir ?? 0), 0);
      const sumLemburJam = groupItems.reduce((s, it) => s + (Number(it.totalJamLembur) || 0), 0);
      const sumTotalLembur = groupItems.reduce((s, it) => s + Math.round(it.uangLembur || 0), 0);
      const sumPotTidakHadir = groupItems.reduce(
        (s, it) => s + Math.round((it.potonganTidakHadir || 0) + (it.potonganCutiIzinSakit || 0)),
        0
      );
      const sumDeduction = groupItems.reduce(
        (s, it) =>
          s +
          Math.round(
            (it.potonganTidakAbsenPulang || 0) +
              (it.potonganTerlambat || 0) +
              (it.potonganKasbon || 0) +
              (it.pph || 0)
          ),
        0
      );
      const sumGaji = groupItems.reduce(
        (s, it) => s + Math.round((it.gajiPokok || 0) + (it.tunjangan || 0)),
        0
      );
      const sumDiterima = groupItems.reduce((s, it) => s + Math.round(it.subtotal || 0), 0);

      const divBody: any[][] = groupItems.map((it) => {
        const reg = it.regHadir ?? it.totalHariDibayar ?? 0;
        const th = it.tidakHadir ?? 0;
        const lib = it.libur ?? Math.max(0, totalDaysInPeriod - (it.totalJadwalKerja ?? reg + th));
        const sabtu = it.sabtuHadir ?? 0;
        const jamLbr = Number(it.totalJamLembur) || 0;
        const rateLbr = Number(it.rateLembur) || 10000;
        const totLbr = Math.round(it.uangLembur || 0);
        const potTh = Math.round((it.potonganTidakHadir || 0) + (it.potonganCutiIzinSakit || 0));
        const ded = Math.round(
          (it.potonganTidakAbsenPulang || 0) +
            (it.potonganTerlambat || 0) +
            (it.potonganKasbon || 0) +
            (it.pph || 0)
        );
        const gajiBase = Math.round((it.gajiPokok || 0) + (it.tunjangan || 0));
        return [
          it.nama,
          formatDashNumber(reg),
          formatDashNumber(th),
          formatDashNumber(lib),
          formatDashNumber(sabtu),
          formatDashHours(jamLbr),
          `Rp${formatAccountingNumber(rateLbr)}`,
          formatDashNumber(totLbr),
          formatDashNumber(potTh),
          formatDashNumber(ded),
          formatDashNumber(gajiBase),
          formatDashNumber(it.subtotal),
        ];
      });

      // Baris SUB TOTAL divisi
      divBody.push([
        { content: 'SUB TOTAL', styles: { fontStyle: 'bold', halign: 'left', fillColor: LIGHT_BLUE } },
        { content: formatDashNumber(sumReg), styles: { fontStyle: 'bold', halign: 'right', fillColor: LIGHT_BLUE } },
        { content: formatDashNumber(sumTidakHadir), styles: { fontStyle: 'bold', halign: 'right', fillColor: LIGHT_BLUE } },
        { content: formatDashNumber(sumLibur), styles: { fontStyle: 'bold', halign: 'right', fillColor: LIGHT_BLUE } },
        { content: formatDashNumber(sumSabtu), styles: { fontStyle: 'bold', halign: 'right', fillColor: LIGHT_BLUE } },
        { content: formatDashHours(sumLemburJam), styles: { fontStyle: 'bold', halign: 'right', fillColor: LIGHT_BLUE } },
        { content: '', styles: { fontStyle: 'bold', halign: 'right', fillColor: LIGHT_BLUE } },
        {
          content: formatDashNumber(sumTotalLembur),
          styles: { fontStyle: 'bold', halign: 'right', fillColor: GREEN_HDR, textColor: [255, 255, 255] },
        },
        {
          content: formatDashNumber(sumPotTidakHadir),
          styles: { fontStyle: 'bold', halign: 'right', fillColor: RED_HDR, textColor: [255, 255, 255] },
        },
        {
          content: formatDashNumber(sumDeduction),
          styles: { fontStyle: 'bold', halign: 'right', fillColor: RED_HDR, textColor: [255, 255, 255] },
        },
        {
          content: formatDashNumber(sumGaji),
          styles: { fontStyle: 'bold', halign: 'right', fillColor: GREEN_HDR, textColor: [255, 255, 255] },
        },
        {
          content: formatDashNumber(sumDiterima),
          styles: { fontStyle: 'bold', halign: 'right', fillColor: GREEN_HDR, textColor: [255, 255, 255] },
        },
      ]);

      autoTable(doc, {
        startY: innerY + 7.5,
        margin: { left: innerLeft, right: innerLeft },
        head: [
          [
            { content: 'Nama', styles: { fillColor: BLUE_HDR } },
            { content: 'Reg.\nHadir', styles: { fillColor: BLUE_HDR } },
            { content: 'Tidak\nHadir', styles: { fillColor: BLUE_HDR } },
            { content: 'Libur', styles: { fillColor: BLUE_HDR } },
            { content: 'Sabtu\nHadir', styles: { fillColor: BLUE_HDR } },
            { content: 'Lembur\n(jam)', styles: { fillColor: BLUE_HDR } },
            { content: 'Biaya\nLembur', styles: { fillColor: BLUE_HDR } },
            { content: 'Total\nLembur', styles: { fillColor: GREEN_HDR } },
            { content: 'Potong\nTidak hadir', styles: { fillColor: RED_HDR } },
            { content: 'Deduction', styles: { fillColor: RED_HDR } },
            { content: 'Gaji', styles: { fillColor: GREEN_HDR } },
            { content: 'Total Diterima', styles: { fillColor: GREEN_HDR } },
          ],
        ],
        body: divBody,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 7.2,
          textColor: [20, 20, 20],
          lineColor: [185, 195, 210],
          lineWidth: 0.2,
          cellPadding: { top: 1.3, right: 1.5, bottom: 1.3, left: 1.5 },
          valign: 'middle',
        },
        headStyles: {
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          halign: 'center',
          fontSize: 6.8,
          lineColor: [255, 255, 255],
          lineWidth: 0.2,
        },
        columnStyles: {
          0: { cellWidth: 31, halign: 'left', fontStyle: 'bold' },
          1: { cellWidth: 10, halign: 'right' },
          2: { cellWidth: 10, halign: 'right' },
          3: { cellWidth: 9, halign: 'right' },
          4: { cellWidth: 10, halign: 'right' },
          5: { cellWidth: 11, halign: 'right' },
          6: { cellWidth: 15, halign: 'right' },
          7: { cellWidth: 16, halign: 'right', fillColor: LIGHT_GREEN },
          8: { cellWidth: 17, halign: 'right', fillColor: LIGHT_GRAY },
          9: { cellWidth: 15, halign: 'right', fillColor: LIGHT_GRAY },
          10: { cellWidth: 19, halign: 'right', fillColor: LIGHT_GREEN },
          11: { cellWidth: 19, halign: 'right', fillColor: LIGHT_GREEN },
        },
      });

      innerY = (doc as any).lastAutoTable?.finalY || innerY + 25;
    });

    // Baris TOTAL PEMBAYARAN di pojok kanan bawah kotak
    innerY += 2.5;
    if (innerY + 10 > pH - 12) {
      doc.addPage('a4', 'portrait');
      innerY = 16;
    }
    const totalBoxW = 67;
    const totalBoxX = innerLeft + innerW - totalBoxW;
    doc.setDrawColor(20, 20, 20);
    doc.setLineWidth(0.35);
    doc.setFillColor(...LIGHT_BLUE);
    doc.rect(totalBoxX, innerY, totalBoxW - 22, 6, 'FD');
    doc.setFillColor(...GREEN_HDR);
    doc.rect(totalBoxX + totalBoxW - 22, innerY, 22, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 15, 15);
    doc.text('TOTAL PEMBAYARAN', totalBoxX + 2, innerY + 4.1);
    doc.setTextColor(255, 255, 255);
    doc.text(formatAccountingNumber(grandTotal), totalBoxX + totalBoxW - 1.8, innerY + 4.1, {
      align: 'right',
    });

    const boxEndY = innerY + 8;
    // Bingkai luar kotak perhitungan gaji jika masih di halaman yang sama
    if (doc.getNumberOfPages() === boxStartPage) {
      doc.setDrawColor(20, 20, 20);
      doc.setLineWidth(0.45);
      doc.rect(pMarginX, boxStartY, pContentW, boxEndY - boxStartY);
    }

    // 3. Berikut rincian lembur : (dikelompokkan rapi per karyawan seperti contoh)
    let lemburY = boxEndY + 7;
    const approvedLemburs = [...(payload.lemburItems || [])].sort((a, b) => {
      const cmpName = (a.nama || '').localeCompare(b.nama || '', 'id-ID');
      if (cmpName !== 0) return cmpName;
      const cmpDate = (a.tanggal || '').localeCompare(b.tanggal || '');
      if (cmpDate !== 0) return cmpDate;
      return (a.jam_mulai || '').localeCompare(b.jam_mulai || '');
    });

    if (approvedLemburs.length > 0) {
      if (lemburY + 28 > pH - 15) {
        doc.addPage('a4', 'portrait');
        lemburY = 16;
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 15, 15);
      doc.text('Berikut rincian lembur :', pMarginX, lemburY);
      lemburY += 3;

      // Kelompokkan lembur per karyawan
      const lemburGroupOrder: string[] = [];
      const lemburByEmp = new Map<string, BbkLemburDetailItem[]>();
      approvedLemburs.forEach((l) => {
        const key = `${(l.nik || '').toUpperCase()}_${l.nama}`;
        if (!lemburByEmp.has(key)) {
          lemburGroupOrder.push(key);
          lemburByEmp.set(key, []);
        }
        lemburByEmp.get(key)!.push(l);
      });

      const drawLemburHeaderBar = (startAtY: number): number => {
        autoTable(doc, {
          startY: startAtY,
          margin: { left: pMarginX, right: pMarginX },
          head: [['Nama', 'Tanggal', 'JamMulai', 'JamSelesai', 'Keterangan', 'Durasi']],
          body: [],
          theme: 'plain',
          headStyles: {
            fillColor: BLUE_HDR,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8,
            halign: 'center',
            cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
          },
          columnStyles: {
            0: { cellWidth: 34 },
            1: { cellWidth: 30 },
            2: { cellWidth: 18 },
            3: { cellWidth: 20 },
            4: { cellWidth: 70 },
            5: { cellWidth: 16 },
          },
        });
        return ((doc as any).lastAutoTable?.finalY || startAtY + 6) + 2.5;
      };

      lemburY = drawLemburHeaderBar(lemburY);

      // Render blok tabel per karyawan dengan jarak kecil antar karyawan
      lemburGroupOrder.forEach((empKey) => {
        const empRows = lemburByEmp.get(empKey) || [];
        if (lemburY + 12 > pH - 14) {
          doc.addPage('a4', 'portrait');
          lemburY = drawLemburHeaderBar(16);
        }
        autoTable(doc, {
          startY: lemburY,
          margin: { left: pMarginX, right: pMarginX },
          body: empRows.map((l) => [
            l.nama,
            formatDateIndonesianLong(l.tanggal),
            (l.jam_mulai || '').slice(0, 5),
            (l.jam_selesai || '').slice(0, 5),
            l.keterangan || '-',
            Number.isInteger(l.durasi_jam) ? String(l.durasi_jam) : Number(l.durasi_jam).toFixed(1),
          ]),
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8,
            textColor: [15, 15, 15],
            lineColor: [68, 114, 196],
            lineWidth: 0.25,
            cellPadding: { top: 1.2, right: 2, bottom: 1.2, left: 2 },
            valign: 'middle',
          },
          columnStyles: {
            0: { cellWidth: 34, halign: 'left' },
            1: { cellWidth: 30, halign: 'left' },
            2: { cellWidth: 18, halign: 'center' },
            3: { cellWidth: 20, halign: 'center' },
            4: { cellWidth: 70, halign: 'left' },
            5: { cellWidth: 16, halign: 'center' },
          },
        });
        lemburY = ((doc as any).lastAutoTable?.finalY || lemburY + 8) + 3;
      });
    }

    // 4. Penutup & Tanda Tangan Pemohon (seperti akhir Halaman 3 contoh)
    if (lemburY + 42 > pH - 12) {
      doc.addPage('a4', 'portrait');
      lemburY = 18;
    } else {
      lemburY += 3;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 15, 15);
    const closingLines = doc.splitTextToSize(
      'Bersama ini saya lampirkan voucher pengajuan pembayarannya. Demikian laporan pengajuan ini saya buat dengan sebenarnya mohon diperiksa kembali. Terima kasih.',
      pContentW
    );
    doc.text(closingLines, pMarginX, lemburY);

    const signTopY = lemburY + closingLines.length * 4.5 + 4;
    const signCenterX = pMarginX + 26;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(payload.divisiSignatureLabel?.trim() || 'Warehouse', signCenterX, signTopY, {
      align: 'center',
    });

    if (payload.pemohonSignatureDataUrl && payload.pemohonSignatureDataUrl.startsWith('data:image/')) {
      try {
        const fmt = payload.pemohonSignatureDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(
          payload.pemohonSignatureDataUrl,
          fmt,
          signCenterX - 16,
          signTopY + 1,
          32,
          14,
          undefined,
          'FAST'
        );
      } catch {
        // ignore
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.text(payload.pemohonName?.trim() || '...........................', signCenterX, signTopY + 18, {
      align: 'center',
    });
    doc.text(formatDateSlashPadded(payload.tanggal), signCenterX, signTopY + 23, {
      align: 'center',
    });
  }

  // Nama file alami sesuai pola user: YYYYMMDD - VCR <keterangan>.pdf
  const dateCompact = String(payload.tanggal || '').replace(/-/g, '') || 'BBK';
  const fileLabel = sanitizeFileSegment(payload.titleFilePrefix || payload.keteranganBaris1 || 'Pengajuan Gaji');
  doc.save(`${dateCompact} - VCR ${fileLabel}.pdf`);
}

/**
 * Export versi Excel (.xlsx) dengan struktur BBK yang sama untuk kebutuhan arsip Finance.
 */
export function exportPayrollBbkToXlsx(payload: BbkExportPayload): void {
  const addressLines =
    payload.companyAddressLines && payload.companyAddressLines.length > 0
      ? payload.companyAddressLines
      : DEFAULT_BBK_COMPANY_CONFIG.companyAddressLines;

  const distinctBanks = Array.from(
    new Set(payload.items.map((it) => (it.bank_name || 'BCA').trim().toUpperCase()).filter(Boolean))
  );
  const bankColLabel =
    distinctBanks.length === 1 ? `No Rekening (${distinctBanks[0]})` : 'No Rekening';
  const singleItem = payload.items.length === 1 ? payload.items[0] : null;
  const resolvedBankTujuan =
    payload.bankTujuan?.trim() || (singleItem ? singleItem.bank_name || 'BCA' : 'Terlampir');
  const resolvedNoRekHeader =
    payload.noRekeningHeader?.trim() || (singleItem ? singleItem.no_rekening || '-' : 'Terlampir');
  const resolvedNamaRekHeader =
    payload.namaRekeningTujuanHeader?.trim() ||
    (singleItem ? singleItem.nama_rekening || singleItem.nama : 'Terlampir');
  const grandTotal = payload.items.reduce((sum, it) => sum + Math.round(Number(it.subtotal) || 0), 0);

  const rows: any[][] = [
    [addressLines[0] || '', '', '', 'No BBK :', payload.noBbk || ''],
    [addressLines[1] || '', '', '', '', ''],
    [addressLines[2] || '', '', '', '', ''],
    ['BUKTI BANK KELUAR (BBK)', '', '', '', ''],
    ['Tanggal', formatDateSlashPadded(payload.tanggal), '', 'Jatuh Tempo', formatDateSlash(payload.jatuhTempo)],
    ['Nama Vendor', payload.namaVendor || '', '', 'No Invoice', payload.noInvoice || ''],
    ['No NPWP/KTP', payload.noNpwpKtp || '', '', 'Bank Tujuan', resolvedBankTujuan],
    ['Contact Person', payload.contactPerson || '', '', 'No Rekening', resolvedNoRekHeader],
    ['', '', '', 'Nama Rekening Tujuan', resolvedNamaRekHeader],
    [],
    ['No Akun (diisi accounting)', 'Nama', bankColLabel, 'PPH', 'Subtotal'],
    ...payload.items.map((it) => {
      const bankUpper = (it.bank_name || 'BCA').trim().toUpperCase();
      const rekText =
        distinctBanks.length > 1 && it.no_rekening
          ? `${bankUpper} - ${it.no_rekening}`
          : it.no_rekening || '-';
      return [it.no_akun || '', it.nama, rekText, it.pph > 0 ? it.pph : '', Math.round(it.subtotal)];
    }),
    ['TOTAL', '', '', '', grandTotal],
    [],
    ['* Pengisian satu BBK hanya untuk akun yang berhubungan ( WAJIB diisi dengan detail dan jelas!!!)'],
    ['Keterangan Tambahan :', payload.keteranganBaris1 || ''],
    ['', payload.keteranganBaris2 || ''],
    [],
    ['Diajukan oleh :', 'Disetujui :', '', 'Dibayar :', 'Dibukukan oleh :'],
    [payload.pemohonName || '', '', '', '', ''],
    [formatDateSlashPadded(payload.tanggal), '', '', '', ''],
    ['Pemohon', 'DIR', '', 'Finance', 'Accounting'],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 30 }, { wch: 26 }, { wch: 20 }, { wch: 20 }];
  ws['!merges'] = [{ s: { r: 3, c: 0 }, e: { r: 3, c: 4 } }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'BBK');

  if (payload.includeRincianAttachment !== false) {
    const rincianSheetRows: any[][] = [
      ['FORM PENGAJUAN & RINCIAN PEMBAYARAN GAJI'],
      [
        `Periode: ${payload.periodLabel || '-'}${payload.periodRangeLabel ? ` (${payload.periodRangeLabel})` : ''}`,
        '',
        `Tanggal: ${formatDateSlashPadded(payload.tanggal)}`,
        '',
        `Jatuh Tempo: ${formatDateSlash(payload.jatuhTempo)}`,
      ],
      [payload.keteranganBaris1 || ''],
      [],
      [
        'No',
        'NIK',
        'Nama',
        'Divisi',
        'Bank',
        'No Rekening',
        'Hari Dibayar',
        'Jadwal Kerja',
        'Gaji Pokok',
        'Tunjangan',
        'Jam Lembur',
        'Uang Lembur',
        'Pot. Alpha',
        'Pot. Cuti/Izin',
        'Pot. Tak Pulang',
        'Pot. Telat',
        'Pot. Kasbon',
        'Total Potongan',
        'PPH',
        'Gaji Bersih (Transfer)',
      ],
      ...payload.items.map((it, idx) => [
        idx + 1,
        it.nik,
        it.nama,
        it.divisi || '',
        (it.bank_name || 'BCA').toUpperCase(),
        it.no_rekening || '-',
        it.totalHariDibayar ?? '',
        it.totalJadwalKerja ?? '',
        Math.round(it.gajiPokok || 0),
        Math.round(it.tunjangan || 0),
        it.totalJamLembur ?? 0,
        Math.round(it.uangLembur || 0),
        Math.round(it.potonganTidakHadir || 0),
        Math.round(it.potonganCutiIzinSakit || 0),
        Math.round(it.potonganTidakAbsenPulang || 0),
        Math.round(it.potonganTerlambat || 0),
        Math.round(it.potonganKasbon || 0),
        Math.round(it.totalPotongan || 0),
        Math.round(it.pph || 0),
        Math.round(it.subtotal || 0),
      ]),
      [
        'TOTAL',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        payload.items.reduce((s, it) => s + Math.round(it.gajiPokok || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.tunjangan || 0), 0),
        payload.items.reduce((s, it) => s + (Number(it.totalJamLembur) || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.uangLembur || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.potonganTidakHadir || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.potonganCutiIzinSakit || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.potonganTidakAbsenPulang || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.potonganTerlambat || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.potonganKasbon || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.totalPotongan || 0), 0),
        payload.items.reduce((s, it) => s + Math.round(it.pph || 0), 0),
        grandTotal,
      ],
    ];
    const wsRincian = XLSX.utils.aoa_to_sheet(rincianSheetRows);
    wsRincian['!cols'] = [
      { wch: 5 },
      { wch: 12 },
      { wch: 24 },
      { wch: 14 },
      { wch: 10 },
      { wch: 18 },
      { wch: 11 },
      { wch: 11 },
      { wch: 14 },
      { wch: 12 },
      { wch: 10 },
      { wch: 13 },
      { wch: 12 },
      { wch: 13 },
      { wch: 14 },
      { wch: 11 },
      { wch: 12 },
      { wch: 14 },
      { wch: 12 },
      { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(wb, wsRincian, 'Perhitungan Gaji');

    if (payload.lemburItems && payload.lemburItems.length > 0) {
      const lemburSheetRows: any[][] = [
        ['RINCIAN LEMBUR KARYAWAN'],
        [`Periode: ${payload.periodLabel || '-'}`],
        [],
        ['Nama', 'Tanggal', 'JamMulai', 'JamSelesai', 'Keterangan', 'Durasi'],
        ...payload.lemburItems.map((l) => [
          l.nama,
          formatDateIndonesianLong(l.tanggal),
          (l.jam_mulai || '').slice(0, 5),
          (l.jam_selesai || '').slice(0, 5),
          l.keterangan || '-',
          l.durasi_jam,
        ]),
      ];
      const wsLembur = XLSX.utils.aoa_to_sheet(lemburSheetRows);
      wsLembur['!cols'] = [{ wch: 24 }, { wch: 20 }, { wch: 11 }, { wch: 11 }, { wch: 42 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(wb, wsLembur, 'Rincian Lembur');
    }
  }

  const dateCompact = String(payload.tanggal || '').replace(/-/g, '') || 'BBK';
  const fileLabel = sanitizeFileSegment(payload.titleFilePrefix || payload.keteranganBaris1 || 'Pengajuan Gaji');
  XLSX.writeFile(wb, `${dateCompact} - VCR ${fileLabel}.xlsx`);
}
