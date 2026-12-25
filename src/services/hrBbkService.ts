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
  // Rincian perhitungan gaji (untuk lampiran Form Pengajuan Pembayaran)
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
  includeRincianAttachment?: boolean;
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

  // Frame garis tipis atas & kanan (mengikuti cetakan formulir BBK Finance)
  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(0.35);
  doc.line(marginX, 11, pageW - marginX, 11);

  // Header kiri: Alamat perusahaan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 15, 15);
  let yAddr = 17.5;
  addressLines.forEach((line) => {
    doc.text(line, marginX + 1, yAddr);
    yAddr += 4.5;
  });

  // Header kanan: No BBK
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const noBbkLabelX = pageW - marginX - 72;
  doc.text('No BBK :', noBbkLabelX, 17.5);
  if (payload.noBbk && payload.noBbk.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.text(payload.noBbk.trim(), noBbkLabelX + 18, 17.5);
  } else {
    doc.text('.......................................', noBbkLabelX + 16, 17.5);
  }

  // Banner abu-abu penuh: BUKTI BANK KELUAR (BBK)
  const bannerY = Math.max(yAddr + 1.5, 31.5);
  doc.setFillColor(200, 200, 200);
  doc.rect(marginX, bannerY, contentW, 8.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 15, 15);
  doc.text('BUKTI BANK KELUAR (BBK)', pageW / 2, bannerY + 5.9, { align: 'center' });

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
    doc.setFontSize(9.5);
    doc.setTextColor(15, 15, 15);
    doc.setDrawColor(40, 40, 40);
    doc.setLineWidth(0.3);

    if (leftLabel) {
      doc.text(leftLabel, leftLabelX, y);
      doc.text(':', leftColonX, y);
      if (leftValue) {
        doc.text(leftValue, leftValX + 1, y);
      }
      doc.line(leftValX, y + 1.4, leftValEndX, y + 1.4);
    }

    doc.text(rightLabel, rightLabelX, y);
    if (rightValue) {
      doc.text(rightValue, rightValX + 1, y);
    }
    doc.line(rightValX, y + 1.4, rightValEndX, y + 1.4);
  };

  let curY = bannerY + 14.5;
  const rowStep = 7;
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
    const rekText =
      distinctBanks.length > 1 && it.no_rekening
        ? `${bankUpper} - ${it.no_rekening}`
        : it.no_rekening || '-';
    const displayName =
      it.nama_rekening && it.nama_rekening.trim().toLowerCase() !== it.nama.trim().toLowerCase()
        ? `${it.nama} (a.n. ${it.nama_rekening.trim()})`
        : it.nama;

    return [
      it.no_akun || '',
      displayName,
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
    startY: curY + 5,
    margin: { left: marginX, right: marginX },
    head: [['No Akun\n(diisi accounting)', 'Nama', bankColLabel, 'PPH', 'Subtotal']],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9.5,
      textColor: [15, 15, 15],
      lineColor: [30, 30, 30],
      lineWidth: 0.3,
      cellPadding: { top: 1.8, right: 3, bottom: 1.8, left: 3 },
      valign: 'middle',
    },
    headStyles: {
      fillColor: [217, 217, 217],
      textColor: [15, 15, 15],
      fontStyle: 'bold',
      halign: 'center',
      lineColor: [30, 30, 30],
      lineWidth: 0.35,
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
        doc.setFontSize(9.5);
        doc.setTextColor(15, 15, 15);
        const textY = data.cell.y + data.cell.height / 2 + 1.2;
        doc.text('Rp', data.cell.x + 2.5, textY);
      }
      // Jika totalPph > 0, opsional tampilkan di kolom PPH? Biarkan TOTAL colSpan 4 sesuai contoh Finance.
      void totalPph;
    },
  });

  let afterTableY = ((doc as any).lastAutoTable?.finalY || curY + 35) + 4.5;

  // Pastikan ruang cukup untuk catatan + keterangan + blok tanda tangan (~55mm)
  if (afterTableY + 54 > pageH - 10) {
    doc.addPage();
    afterTableY = 18;
  }

  // Catatan merah italic wajib sesuai format BBK
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(192, 0, 0);
  doc.text(
    '* Pengisian satu BBK hanya untuk akun yang berhubungan ( WAJIB diisi dengan detail dan jelas!!!)',
    marginX,
    afterTableY
  );

  // Keterangan Tambahan (2 baris bergaris bawah)
  const ketY = afterTableY + 9;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 15, 15);
  doc.text('Keterangan Tambahan :', marginX + 1, ketY);

  const ketLineStartX = marginX + 44;
  const ketLineEndX = pageW - marginX - 2;
  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(0.3);

  // Baris 1 (biru gelap bold sesuai contoh)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(31, 78, 121);
  doc.text(payload.keteranganBaris1 || '', ketLineStartX + 1, ketY);
  doc.line(ketLineStartX, ketY + 1.5, ketLineEndX, ketY + 1.5);

  // Baris 2 (hitam normal)
  const ketY2 = ketY + 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 15, 15);
  doc.text(payload.keteranganBaris2 || '', ketLineStartX + 1, ketY2);
  doc.line(ketLineStartX, ketY2 + 1.5, ketLineEndX, ketY2 + 1.5);

  // Blok 4 Tanda Tangan (Diajukan oleh | Disetujui | Dibayar | Dibukukan oleh)
  const sigTopY = ketY2 + 10.5;
  const sigColCenters = [
    marginX + 26, // Diajukan oleh / Pemohon
    marginX + 94, // Disetujui / DIR
    marginX + 201, // Dibayar / Finance
    marginX + 248, // Dibukukan oleh / Accounting
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 15, 15);
  doc.text('Diajukan oleh :', sigColCenters[0], sigTopY, { align: 'center' });
  doc.text('Disetujui :', sigColCenters[1], sigTopY, { align: 'center' });
  doc.text('Dibayar :', sigColCenters[2], sigTopY, { align: 'center' });
  doc.text('Dibukukan oleh :', sigColCenters[3], sigTopY, { align: 'center' });

  // Opsional gambar TTD pemohon (jika diunggah)
  if (payload.pemohonSignatureDataUrl && payload.pemohonSignatureDataUrl.startsWith('data:image/')) {
    try {
      const fmt = payload.pemohonSignatureDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(
        payload.pemohonSignatureDataUrl,
        fmt,
        sigColCenters[0] - 18,
        sigTopY + 1.5,
        36,
        15,
        undefined,
        'FAST'
      );
    } catch {
      // Abaikan jika gambar TTD tidak valid
    }
  }

  const sigNameY = sigTopY + 19.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  if (payload.pemohonName && payload.pemohonName.trim()) {
    doc.text(payload.pemohonName.trim(), sigColCenters[0], sigNameY, { align: 'center' });
    doc.text(formatDateSlashPadded(payload.tanggal), sigColCenters[0], sigNameY + 4.8, {
      align: 'center',
    });
  } else {
    doc.text('...........................', sigColCenters[0], sigNameY + 4.2, { align: 'center' });
  }

  doc.text('...............................', sigColCenters[1], sigNameY + 4.2, { align: 'center' });
  doc.text('...........................', sigColCenters[2], sigNameY + 4.2, { align: 'center' });
  doc.text('.........................', sigColCenters[3], sigNameY + 4.2, { align: 'center' });

  const sigRoleY = sigNameY + 9.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Pemohon', sigColCenters[0], sigRoleY, { align: 'center' });
  doc.text('DIR', sigColCenters[1], sigRoleY, { align: 'center' });
  doc.text('Finance', sigColCenters[2], sigRoleY, { align: 'center' });
  doc.text('Accounting', sigColCenters[3], sigRoleY, { align: 'center' });

  // =========================================================================
  // HALAMAN 2+: LAMPIRAN FORM PENGAJUAN & RINCIAN PEMBAYARAN GAJI
  // =========================================================================
  if (payload.includeRincianAttachment !== false) {
    doc.addPage('a4', 'landscape');

    // Kop & Banner
    doc.setDrawColor(60, 60, 60);
    doc.setLineWidth(0.35);
    doc.line(marginX, 11, pageW - marginX, 11);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 15, 15);
    let ry = 16.5;
    addressLines.forEach((line) => {
      doc.text(line, marginX + 1, ry);
      ry += 4;
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `Tanggal: ${formatDateSlashPadded(payload.tanggal)}   |   Jatuh Tempo: ${formatDateSlash(payload.jatuhTempo)}`,
      pageW - marginX - 1,
      16.5,
      { align: 'right' }
    );
    if (payload.periodLabel) {
      doc.text(
        `Periode Gaji: ${payload.periodLabel}${payload.periodRangeLabel ? ` (${payload.periodRangeLabel})` : ''}`,
        pageW - marginX - 1,
        21,
        { align: 'right' }
      );
    }

    const rBannerY = Math.max(ry + 1, 29);
    doc.setFillColor(200, 200, 200);
    doc.rect(marginX, rBannerY, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 15, 15);
    doc.text('FORM PENGAJUAN & RINCIAN PEMBAYARAN GAJI', pageW / 2, rBannerY + 5.5, { align: 'center' });

    // Info ringkas pengajuan
    const infoY = rBannerY + 13;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(31, 78, 121);
    doc.text(payload.keteranganBaris1 || 'Pengajuan Pembayaran Gaji Karyawan', marginX + 1, infoY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 40, 40);
    doc.text(
      `Jumlah Karyawan: ${payload.items.length} orang   |   Total Pengajuan: Rp ${formatAccountingNumber(grandTotal)}`,
      pageW - marginX - 1,
      infoY,
      { align: 'right' }
    );

    const sumGajiPokok = payload.items.reduce((s, it) => s + Math.round(it.gajiPokok || 0), 0);
    const sumTunjangan = payload.items.reduce((s, it) => s + Math.round(it.tunjangan || 0), 0);
    const sumLembur = payload.items.reduce((s, it) => s + Math.round(it.uangLembur || 0), 0);
    const sumPotongan = payload.items.reduce((s, it) => s + Math.round(it.totalPotongan || 0), 0);
    const sumPph = payload.items.reduce((s, it) => s + Math.round(it.pph || 0), 0);

    const rincianRows: any[][] = payload.items.map((it, idx) => {
      const potParts: string[] = [];
      if ((it.potonganTidakHadir || 0) > 0) potParts.push(`Alpha ${formatAccountingNumber(it.potonganTidakHadir || 0)}`);
      if ((it.potonganCutiIzinSakit || 0) > 0) potParts.push(`Cuti/Izin ${formatAccountingNumber(it.potonganCutiIzinSakit || 0)}`);
      if ((it.potonganTidakAbsenPulang || 0) > 0) potParts.push(`Tak Pulang ${formatAccountingNumber(it.potonganTidakAbsenPulang || 0)}`);
      if ((it.potonganTerlambat || 0) > 0) potParts.push(`Telat ${formatAccountingNumber(it.potonganTerlambat || 0)}`);
      if ((it.potonganKasbon || 0) > 0) potParts.push(`Kasbon ${formatAccountingNumber(it.potonganKasbon || 0)}`);
      const potDetailText =
        (it.totalPotongan || 0) > 0
          ? `${formatAccountingNumber(it.totalPotongan || 0)}${potParts.length ? `\n(${potParts.join(', ')})` : ''}`
          : '-';

      const lemburText =
        (it.uangLembur || 0) > 0
          ? `${formatAccountingNumber(it.uangLembur || 0)}${it.totalJamLembur ? `\n(${it.totalJamLembur} jam)` : ''}`
          : '-';

      const bankText = it.no_rekening
        ? `${(it.bank_name || 'BCA').toUpperCase()}\n${it.no_rekening}`
        : '-';

      const hariText =
        it.totalJadwalKerja !== undefined
          ? `${it.totalHariDibayar ?? 0}/${it.totalJadwalKerja}`
          : '-';

      return [
        String(idx + 1),
        `${it.nama}\n${it.nik}${it.divisi ? ` · ${it.divisi}` : ''}`,
        bankText,
        hariText,
        formatAccountingNumber(it.gajiPokok || 0),
        (it.tunjangan || 0) > 0 ? formatAccountingNumber(it.tunjangan || 0) : '-',
        lemburText,
        potDetailText,
        (it.pph || 0) > 0 ? formatAccountingNumber(it.pph) : '-',
        formatAccountingNumber(it.subtotal),
      ];
    });

    rincianRows.push([
      { content: 'TOTAL', colSpan: 4, styles: { halign: 'center', fontStyle: 'bold' } },
      { content: formatAccountingNumber(sumGajiPokok), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: sumTunjangan > 0 ? formatAccountingNumber(sumTunjangan) : '-', styles: { halign: 'right', fontStyle: 'bold' } },
      { content: sumLembur > 0 ? formatAccountingNumber(sumLembur) : '-', styles: { halign: 'right', fontStyle: 'bold' } },
      { content: sumPotongan > 0 ? formatAccountingNumber(sumPotongan) : '-', styles: { halign: 'right', fontStyle: 'bold' } },
      { content: sumPph > 0 ? formatAccountingNumber(sumPph) : '-', styles: { halign: 'right', fontStyle: 'bold' } },
      { content: `Rp ${formatAccountingNumber(grandTotal)}`, styles: { halign: 'right', fontStyle: 'bold' } },
    ]);

    autoTable(doc, {
      startY: infoY + 4,
      margin: { left: marginX, right: marginX },
      head: [
        [
          'No',
          'Nama / NIK / Divisi',
          'Rekening',
          'Hari',
          'Gaji Pokok',
          'Tunjangan',
          'Lembur',
          'Potongan',
          'PPH',
          'Gaji Bersih',
        ],
      ],
      body: rincianRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        textColor: [15, 15, 15],
        lineColor: [40, 40, 40],
        lineWidth: 0.25,
        cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
        valign: 'middle',
      },
      headStyles: {
        fillColor: [217, 217, 217],
        textColor: [15, 15, 15],
        fontStyle: 'bold',
        halign: 'center',
        lineColor: [30, 30, 30],
        lineWidth: 0.3,
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 46, halign: 'left' },
        2: { cellWidth: 32, halign: 'center' },
        3: { cellWidth: 14, halign: 'center' },
        4: { cellWidth: 26, halign: 'right' },
        5: { cellWidth: 22, halign: 'right' },
        6: { cellWidth: 26, halign: 'right' },
        7: { cellWidth: 45, halign: 'right' },
        8: { cellWidth: 20, halign: 'right' },
        9: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
      },
    });

    // Blok Tanda Tangan Rincian
    let rAfterY = ((doc as any).lastAutoTable?.finalY || infoY + 40) + 10;
    if (rAfterY + 34 > pageH - 10) {
      doc.addPage('a4', 'landscape');
      rAfterY = 20;
    }
    const rSigCenters = [marginX + 36, pageW / 2, pageW - marginX - 36];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 15, 15);
    doc.text('Diajukan oleh,', rSigCenters[0], rAfterY, { align: 'center' });
    doc.text('Diperiksa oleh,', rSigCenters[1], rAfterY, { align: 'center' });
    doc.text('Disetujui oleh,', rSigCenters[2], rAfterY, { align: 'center' });

    if (payload.pemohonSignatureDataUrl && payload.pemohonSignatureDataUrl.startsWith('data:image/')) {
      try {
        const fmt = payload.pemohonSignatureDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(payload.pemohonSignatureDataUrl, fmt, rSigCenters[0] - 16, rAfterY + 1.5, 32, 13, undefined, 'FAST');
      } catch {
        // ignore
      }
    }

    doc.text(payload.pemohonName?.trim() || '...........................', rSigCenters[0], rAfterY + 18, { align: 'center' });
    doc.text('...........................', rSigCenters[1], rAfterY + 18, { align: 'center' });
    doc.text('...........................', rSigCenters[2], rAfterY + 18, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.text('Pemohon', rSigCenters[0], rAfterY + 23, { align: 'center' });
    doc.text('Finance', rSigCenters[1], rAfterY + 23, { align: 'center' });
    doc.text('DIR', rSigCenters[2], rAfterY + 23, { align: 'center' });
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
    XLSX.utils.book_append_sheet(wb, wsRincian, 'Rincian Pengajuan');
  }

  const dateCompact = String(payload.tanggal || '').replace(/-/g, '') || 'BBK';
  const fileLabel = sanitizeFileSegment(payload.titleFilePrefix || payload.keteranganBaris1 || 'Pengajuan Gaji');
  XLSX.writeFile(wb, `${dateCompact} - VCR ${fileLabel}.xlsx`);
}
