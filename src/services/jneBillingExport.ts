import {
  JneDetectedRecord,
  JneSheetTab,
  cleanResi,
  normalizeDate,
} from './jneRekapParser';

export type JneBillingExportFormat = 'pdf' | 'excel';

export interface JneBillingExportOptions {
  records: JneDetectedRecord[];
  sheetTab: JneSheetTab;
  startDate: string; // YYYY-MM-DD or ''
  endDate: string; // YYYY-MM-DD or ''
  format: JneBillingExportFormat;
  documentNo?: string;
  preparedBy?: string;
  financeNote?: string;
  filterSummary?: string;
}

export interface JneBillingSummary {
  records: JneDetectedRecord[];
  totalResi: number;
  totalOngkir: number;
  totalAsuransi: number;
  grandTotal: number;
  emptyDeskripsiCount: number;
  effectiveStartDate: string;
  effectiveEndDate: string;
}

const MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatIndonesianDateShort(isoDate: string): string {
  const clean = normalizeDate(isoDate);
  if (!clean) return '-';
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  const y = parts[0];
  const mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  const d = parts[2];
  return `${d} ${MONTH_NAMES_ID[mIdx]} ${y}`;
}

export function formatRupiahId(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function buildDefaultBillingDocNo(
  sheetTab: JneSheetTab,
  startDate: string,
  endDate: string
): string {
  const prefix = sheetTab === 'corporate' ? 'TAG-JNEC' : 'TAG-JNEM';
  const refDate = normalizeDate(endDate) || normalizeDate(startDate) || normalizeDate(new Date());
  const ym = refDate ? refDate.slice(0, 7).replace('-', '') : '000000';
  return `${prefix}-${ym}-01`;
}

/**
 * Filter records by inclusive date range [startDate..endDate] and sort chronologically
 * (oldest -> newest, then by no_resi) for formal Finance billing statements.
 */
export function prepareJneBillingData(
  sourceRecords: JneDetectedRecord[],
  startDate: string,
  endDate: string
): JneBillingSummary {
  const normStart = normalizeDate(startDate);
  const normEnd = normalizeDate(endDate);

  const matched = sourceRecords.filter((rec) => {
    const recDate = normalizeDate(rec.tanggal);
    if (normStart && (!recDate || recDate < normStart)) return false;
    if (normEnd && (!recDate || recDate > normEnd)) return false;
    return true;
  });

  const sorted = [...matched].sort((a, b) => {
    const da = normalizeDate(a.tanggal);
    const db = normalizeDate(b.tanggal);
    if (da !== db) return da.localeCompare(db);
    return cleanResi(a.no_resi).localeCompare(cleanResi(b.no_resi));
  });

  let totalOngkir = 0;
  let totalAsuransi = 0;
  let emptyDeskripsiCount = 0;
  let minDate = '';
  let maxDate = '';

  for (const r of sorted) {
    totalOngkir += Number(r.nominal) || 0;
    totalAsuransi += Number(r.asuransi) || 0;
    if (!String(r.deskripsi || '').trim()) emptyDeskripsiCount++;
    const d = normalizeDate(r.tanggal);
    if (d) {
      if (!minDate || d < minDate) minDate = d;
      if (!maxDate || d > maxDate) maxDate = d;
    }
  }

  return {
    records: sorted,
    totalResi: sorted.length,
    totalOngkir,
    totalAsuransi,
    grandTotal: totalOngkir + totalAsuransi,
    emptyDeskripsiCount,
    effectiveStartDate: normStart || minDate,
    effectiveEndDate: normEnd || maxDate,
  };
}

function buildPeriodLabel(startDate: string, endDate: string): string {
  if (startDate && endDate) {
    if (startDate === endDate) return formatIndonesianDateShort(startDate);
    return `${formatIndonesianDateShort(startDate)} s/d ${formatIndonesianDateShort(endDate)}`;
  }
  if (startDate) return `Mulai ${formatIndonesianDateShort(startDate)}`;
  if (endDate) return `Sampai ${formatIndonesianDateShort(endDate)}`;
  return 'Semua Periode';
}

function buildExportFilename(
  sheetTab: JneSheetTab,
  startDate: string,
  endDate: string,
  ext: 'pdf' | 'xlsx'
): string {
  const account = sheetTab === 'corporate' ? 'JNECorporate' : 'JNEMember';
  const s = normalizeDate(startDate).replace(/-/g, '');
  const e = normalizeDate(endDate).replace(/-/g, '');
  const rangePart = s && e ? `${s}_${e}` : s || e || normalizeDate(new Date()).replace(/-/g, '');
  return `Tagihan_${account}_${rangePart}.${ext}`;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Export Finance-ready Excel (.xlsx) using ExcelJS with crisp borders, accounting Rupiah format,
 * text-safe No. Resi ('@'), SUM formulas, landscape A4 print setup, and formal signature block.
 */
async function exportJneBillingExcel(
  summary: JneBillingSummary,
  options: JneBillingExportOptions
): Promise<string> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = options.preparedBy || 'Chocochips Logistik';
  workbook.created = new Date();

  const isCorporate = options.sheetTab === 'corporate';
  const accountTitle = isCorporate ? 'JNE CORPORATE' : 'JNE MEMBER';
  const sheetName = isCorporate ? 'Tagihan JNE Corporate' : 'Tagihan JNE Member';
  const docNo =
    (options.documentNo || '').trim() ||
    buildDefaultBillingDocNo(options.sheetTab, summary.effectiveStartDate, summary.effectiveEndDate);
  const periodLabel = buildPeriodLabel(summary.effectiveStartDate, summary.effectiveEndDate);
  const printDateLabel = formatIndonesianDateShort(normalizeDate(new Date()));
  const preparedBy = (options.preparedBy || 'Admin Logistik').trim();
  const financeNote = (options.financeNote || '').trim();

  const totalCols = isCorporate ? 11 : 9;
  const lastColLetter = isCorporate ? 'K' : 'I';

  const ws = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 9, showGridLines: true }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.5,
        bottom: 0.5,
        header: 0.25,
        footer: 0.25,
      },
      printTitlesRow: '9:9',
    },
  });

  // Column definitions
  ws.columns = isCorporate
    ? [
        { key: 'no', width: 5.5 },
        { key: 'tanggal', width: 12.5 },
        { key: 'no_resi', width: 20 },
        { key: 'deskripsi', width: 32 },
        { key: 'layanan', width: 11 },
        { key: 'penerima', width: 23 },
        { key: 'tujuan', width: 18 },
        { key: 'status', width: 16 },
        { key: 'ongkir', width: 15 },
        { key: 'asuransi', width: 14 },
        { key: 'total', width: 16 },
      ]
    : [
        { key: 'no', width: 5.5 },
        { key: 'tanggal', width: 13 },
        { key: 'no_resi', width: 21 },
        { key: 'deskripsi', width: 36 },
        { key: 'layanan', width: 12 },
        { key: 'penerima', width: 24 },
        { key: 'tujuan', width: 19 },
        { key: 'pengirim', width: 21 },
        { key: 'ongkir', width: 16.5 },
      ];

  const thinBorderColor = { argb: 'FFCBD5E1' };
  const darkBorderColor = { argb: 'FF1E293B' };
  const cellBorder = {
    top: { style: 'thin' as const, color: thinBorderColor },
    left: { style: 'thin' as const, color: thinBorderColor },
    bottom: { style: 'thin' as const, color: thinBorderColor },
    right: { style: 'thin' as const, color: thinBorderColor },
  };

  // Row 1: Letterhead Title
  const midCol = isCorporate ? 6 : 5;
  const rightStartLetter = isCorporate ? 'G' : 'F';
  const leftEndLetter = isCorporate ? 'F' : 'E';

  ws.mergeCells(`A1:${leftEndLetter}1`);
  ws.mergeCells(`${rightStartLetter}1:${lastColLetter}1`);
  const brandCell = ws.getCell('A1');
  brandCell.value = 'CHOCOCHIPS';
  brandCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF0F172A' } };
  brandCell.alignment = { vertical: 'middle', horizontal: 'left' };

  const titleCell = ws.getCell(`${rightStartLetter}1`);
  titleCell.value = `REKAPITULASI TAGIHAN PENGIRIMAN ${accountTitle}`;
  titleCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1E293B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'right' };
  ws.getRow(1).height = 24;

  // Row 2: Subtitle & Divider
  ws.mergeCells(`A2:${leftEndLetter}2`);
  ws.mergeCells(`${rightStartLetter}2:${lastColLetter}2`);
  const subLeft = ws.getCell('A2');
  subLeft.value = 'Divisi Logistik & Operasional Gudang — Lampiran Pengajuan Finance';
  subLeft.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
  subLeft.alignment = { vertical: 'middle', horizontal: 'left' };

  const subRight = ws.getCell(`${rightStartLetter}2`);
  subRight.value = `No. Dokumen: ${docNo}`;
  subRight.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF334155' } };
  subRight.alignment = { vertical: 'middle', horizontal: 'right' };
  ws.getRow(2).height = 17;

  for (let c = 1; c <= totalCols; c++) {
    ws.getRow(2).getCell(c).border = {
      bottom: { style: 'medium', color: darkBorderColor },
    };
  }

  ws.getRow(3).height = 8;

  // Rows 4-7: Metadata (Left) + Summary Box (Right)
  const metaRows: Array<[string, string]> = [
    ['Periode Pengiriman', periodLabel],
    ['Tanggal Cetak', printDateLabel],
    ['Diajukan Oleh', preparedBy],
    [
      'Keterangan / Filter',
      financeNote || options.filterSummary || `Seluruh resi ${accountTitle} pada periode terpilih`,
    ],
  ];

  const sumLabelCol = isCorporate ? 'I' : 'G';
  const sumLabelEndCol = isCorporate ? 'J' : 'H';
  const sumValCol = lastColLetter;

  metaRows.forEach(([label, val], idx) => {
    const r = 4 + idx;
    ws.getRow(r).height = 18;
    ws.mergeCells(`A${r}:B${r}`);
    ws.mergeCells(`C${r}:${leftEndLetter}${r}`);
    const lc = ws.getCell(`A${r}`);
    lc.value = label;
    lc.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF475569' } };
    lc.alignment = { vertical: 'middle', horizontal: 'left' };

    const vc = ws.getCell(`C${r}`);
    vc.value = `: ${val}`;
    vc.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
    vc.alignment = { vertical: 'middle', horizontal: 'left', wrapText: idx === 3 };
  });

  // Summary Box on right (Rows 4-7)
  const firstDataRow = 10;
  const lastDataRow = firstDataRow + summary.records.length - 1;
  const ongkirColLetter = isCorporate ? 'I' : 'I';
  const asuransiColLetter = 'J';
  const totalColLetter = 'K';

  const summaryItems: Array<{ label: string; value: any; numFmt?: string; isGrand?: boolean }> =
    isCorporate
      ? [
          { label: 'Jumlah Resi', value: summary.totalResi, numFmt: '#,##0" resi"' },
          {
            label: 'Total Ongkir',
            value:
              summary.records.length > 0
                ? { formula: `SUM(${ongkirColLetter}${firstDataRow}:${ongkirColLetter}${lastDataRow})` }
                : 0,
            numFmt: '"Rp "#,##0',
          },
          {
            label: 'Total Asuransi',
            value:
              summary.records.length > 0
                ? { formula: `SUM(${asuransiColLetter}${firstDataRow}:${asuransiColLetter}${lastDataRow})` }
                : 0,
            numFmt: '"Rp "#,##0',
          },
          {
            label: 'TOTAL TAGIHAN',
            value:
              summary.records.length > 0
                ? { formula: `SUM(${totalColLetter}${firstDataRow}:${totalColLetter}${lastDataRow})` }
                : 0,
            numFmt: '"Rp "#,##0',
            isGrand: true,
          },
        ]
      : [
          { label: 'Jumlah Resi', value: summary.totalResi, numFmt: '#,##0" resi"' },
          {
            label: 'Rata-rata / Resi',
            value: summary.totalResi > 0 ? Math.round(summary.totalOngkir / summary.totalResi) : 0,
            numFmt: '"Rp "#,##0',
          },
          {
            label: 'Akun Tagihan',
            value: accountTitle,
          },
          {
            label: 'TOTAL TAGIHAN',
            value:
              summary.records.length > 0
                ? { formula: `SUM(${ongkirColLetter}${firstDataRow}:${ongkirColLetter}${lastDataRow})` }
                : 0,
            numFmt: '"Rp "#,##0',
            isGrand: true,
          },
        ];

  summaryItems.forEach((item, idx) => {
    const r = 4 + idx;
    ws.mergeCells(`${sumLabelCol}${r}:${sumLabelEndCol}${r}`);
    const lc = ws.getCell(`${sumLabelCol}${r}`);
    lc.value = item.label;
    lc.font = {
      name: 'Calibri',
      size: item.isGrand ? 10 : 9.5,
      bold: true,
      color: { argb: item.isGrand ? 'FF0F172A' : 'FF334155' },
    };
    lc.alignment = { vertical: 'middle', horizontal: 'left' };
    lc.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: item.isGrand ? 'FFE2E8F0' : 'FFF8FAFC' },
    };

    const vc = ws.getCell(`${sumValCol}${r}`);
    vc.value = item.value;
    if (item.numFmt) vc.numFmt = item.numFmt;
    vc.font = {
      name: 'Calibri',
      size: item.isGrand ? 10.5 : 9.5,
      bold: true,
      color: { argb: 'FF0F172A' },
    };
    vc.alignment = { vertical: 'middle', horizontal: 'right' };
    vc.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: item.isGrand ? 'FFE2E8F0' : 'FFFFFFFF' },
    };

    // Border across merged summary cells
    const startIdx = isCorporate ? 9 : 7;
    for (let c = startIdx; c <= totalCols; c++) {
      ws.getRow(r).getCell(c).border = {
        top: {
          style: item.isGrand ? 'medium' : 'thin',
          color: item.isGrand ? darkBorderColor : thinBorderColor,
        },
        bottom: {
          style: item.isGrand ? 'medium' : 'thin',
          color: item.isGrand ? darkBorderColor : thinBorderColor,
        },
        left: { style: 'thin', color: thinBorderColor },
        right: { style: 'thin', color: thinBorderColor },
      };
    }
  });

  ws.getRow(8).height = 10;

  // Row 9: Table Header
  const headers = isCorporate
    ? [
        'No',
        'Tanggal',
        'No. Resi',
        'Deskripsi Pengiriman',
        'Layanan',
        'Penerima',
        'Kota Tujuan',
        'Status Tagihan',
        'Ongkir (Rp)',
        'Asuransi (Rp)',
        'Total (Rp)',
      ]
    : [
        'No',
        'Tanggal',
        'No. Resi',
        'Deskripsi Pengiriman',
        'Layanan',
        'Penerima',
        'Tujuan',
        'Pengirim',
        'Ongkir (Rp)',
      ];

  const headerRow = ws.getRow(9);
  headerRow.height = 24;
  headers.forEach((h, idx) => {
    const colNum = idx + 1;
    const cell = headerRow.getCell(colNum);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    const isNumericHeader = isCorporate ? colNum >= 9 : colNum === 9;
    const isCenterHeader = colNum === 1 || colNum === 2 || colNum === 5;
    cell.alignment = {
      vertical: 'middle',
      horizontal: isNumericHeader ? 'right' : isCenterHeader ? 'center' : 'left',
    };
    cell.border = {
      top: { style: 'thin', color: darkBorderColor },
      bottom: { style: 'medium', color: darkBorderColor },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } },
    };
  });

  // Data Rows (Row 10+)
  summary.records.forEach((rec, idx) => {
    const rowIdx = firstDataRow + idx;
    const row = ws.getRow(rowIdx);
    const isEven = idx % 2 === 1;
    const zebraFill = isEven
      ? { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF8FAFC' } }
      : { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFFFFF' } };

    const resiText = cleanResi(rec.no_resi);
    const tglText = formatIndonesianDateShort(rec.tanggal);
    const deskripsiText = (rec.deskripsi || '').trim() || '-';
    const layananText = (rec.layanan || '').trim() || '-';
    const penerimaText = (rec.nama_tujuan || '').trim() || '-';
    const tujuanText = (rec.alamat_tujuan || '').trim() || '-';
    const ongkirVal = Number(rec.nominal) || 0;

    if (isCorporate) {
      const statusText = (rec.status_pembayaran || '').trim() || 'Belum Ada Tagihan';
      const asuransiVal = Number(rec.asuransi) || 0;
      row.values = [
        idx + 1,
        tglText,
        resiText,
        deskripsiText,
        layananText,
        penerimaText,
        tujuanText,
        statusText,
        ongkirVal,
        asuransiVal,
        { formula: `I${rowIdx}+J${rowIdx}` },
      ];
    } else {
      const pengirimText = (rec.nama_pengirim || '').trim() || '-';
      row.values = [
        idx + 1,
        tglText,
        resiText,
        deskripsiText,
        layananText,
        penerimaText,
        tujuanText,
        pengirimText,
        ongkirVal,
      ];
    }

    row.height = deskripsiText.length > 42 || penerimaText.length > 28 ? 28 : 19;

    for (let c = 1; c <= totalCols; c++) {
      const cell = row.getCell(c);
      cell.fill = zebraFill;
      cell.border = cellBorder;
      cell.font = {
        name: c === 3 ? 'Consolas' : 'Calibri',
        size: 9.5,
        bold: isCorporate && c === 11,
        color: {
          argb:
            c === 4 && deskripsiText === '-'
              ? 'FF94A3B8'
              : 'FF0F172A',
        },
      };

      if (c === 1 || c === 2 || c === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (c === 3) {
        cell.numFmt = '@';
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else if (isCorporate ? c >= 9 : c === 9) {
        cell.numFmt = '"Rp "#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: c === 4 || c === 6 };
      }
    }
  });

  // Grand Total Footer Row
  const totalRowIdx = lastDataRow + 1;
  const totalRow = ws.getRow(totalRowIdx);
  totalRow.height = 24;

  const mergeTotalEndLetter = isCorporate ? 'H' : 'H';
  ws.mergeCells(`A${totalRowIdx}:${mergeTotalEndLetter}${totalRowIdx}`);
  const totalLabelCell = ws.getCell(`A${totalRowIdx}`);
  totalLabelCell.value = `TOTAL TAGIHAN (${summary.totalResi.toLocaleString('id-ID')} RESI)`;
  totalLabelCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  totalLabelCell.alignment = { vertical: 'middle', horizontal: 'right' };

  if (isCorporate) {
    totalRow.getCell(9).value =
      summary.records.length > 0 ? { formula: `SUM(I${firstDataRow}:I${lastDataRow})` } : 0;
    totalRow.getCell(10).value =
      summary.records.length > 0 ? { formula: `SUM(J${firstDataRow}:J${lastDataRow})` } : 0;
    totalRow.getCell(11).value =
      summary.records.length > 0 ? { formula: `SUM(K${firstDataRow}:K${lastDataRow})` } : 0;
  } else {
    totalRow.getCell(9).value =
      summary.records.length > 0 ? { formula: `SUM(I${firstDataRow}:I${lastDataRow})` } : 0;
  }

  for (let c = 1; c <= totalCols; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = {
      top: { style: 'medium', color: darkBorderColor },
      bottom: { style: 'double', color: darkBorderColor },
      left: { style: 'thin', color: thinBorderColor },
      right: { style: 'thin', color: thinBorderColor },
    };
    if (isCorporate ? c >= 9 : c === 9) {
      cell.numFmt = '"Rp "#,##0';
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
  }

  // Formal Finance Sign-Off Block
  const sigStartRow = totalRowIdx + 3;
  const sigCols: Array<[string, string, string, string]> = isCorporate
    ? [
        ['A', 'C', 'Diajukan Oleh,', preparedBy],
        ['E', 'G', 'Diperiksa Oleh,', 'Tim Finance'],
        ['I', 'K', 'Disetujui Oleh,', 'Finance Manager'],
      ]
    : [
        ['A', 'C', 'Diajukan Oleh,', preparedBy],
        ['D', 'F', 'Diperiksa Oleh,', 'Tim Finance'],
        ['G', 'I', 'Disetujui Oleh,', 'Finance Manager'],
      ];

  ws.getRow(sigStartRow).height = 18;
  ws.getRow(sigStartRow + 1).height = 18;
  ws.getRow(sigStartRow + 2).height = 18;
  ws.getRow(sigStartRow + 3).height = 18;
  ws.getRow(sigStartRow + 4).height = 18;

  sigCols.forEach(([startL, endL, heading, roleText]) => {
    ws.mergeCells(`${startL}${sigStartRow}:${endL}${sigStartRow}`);
    const hCell = ws.getCell(`${startL}${sigStartRow}`);
    hCell.value = heading;
    hCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
    hCell.alignment = { vertical: 'middle', horizontal: 'center' };

    const lineRow = sigStartRow + 4;
    ws.mergeCells(`${startL}${lineRow}:${endL}${lineRow}`);
    const nameCell = ws.getCell(`${startL}${lineRow}`);
    nameCell.value = `( ${roleText} )`;
    nameCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
    nameCell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // Ensure midCol is referenced cleanly (prevents unused warning)
  void midCol;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = buildExportFilename(
    options.sheetTab,
    summary.effectiveStartDate,
    summary.effectiveEndDate,
    'xlsx'
  );
  triggerBrowserDownload(blob, filename);
  return filename;
}

/**
 * Export Finance-ready PDF (.pdf) using jsPDF + jspdf-autotable with formal corporate letterhead,
 * bordered metadata & billing summary box, full grid table with repeating headers, page numbers,
 * and clean 3-column Finance approval signature block.
 */
async function exportJneBillingPdf(
  summary: JneBillingSummary,
  options: JneBillingExportOptions
): Promise<string> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = (autoTableModule as any).default || (autoTableModule as any).autoTable;

  const isCorporate = options.sheetTab === 'corporate';
  const accountTitle = isCorporate ? 'JNE CORPORATE' : 'JNE MEMBER';
  const docNo =
    (options.documentNo || '').trim() ||
    buildDefaultBillingDocNo(options.sheetTab, summary.effectiveStartDate, summary.effectiveEndDate);
  const periodLabel = buildPeriodLabel(summary.effectiveStartDate, summary.effectiveEndDate);
  const printDateLabel = formatIndonesianDateShort(normalizeDate(new Date()));
  const preparedBy = (options.preparedBy || 'Admin Logistik').trim();
  const financeNote = (options.financeNote || '').trim();

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297
  const pageHeight = doc.internal.pageSize.getHeight(); // 210
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 273

  // 1. Corporate Letterhead (Top of Page 1)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('CHOCOCHIPS', marginX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Divisi Logistik & Operasional Gudang', marginX, 18.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`REKAPITULASI TAGIHAN PENGIRIMAN ${accountTitle}`, pageWidth - marginX, 14, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Dokumen Lampiran Pengajuan Finance · ${docNo}`, pageWidth - marginX, 18.5, {
    align: 'right',
  });

  // Crisp divider rule
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, 21, pageWidth - marginX, 21);

  // 2. Bordered Metadata & Billing Summary Box
  const boxY = 24;
  const boxHeight = isCorporate ? 24 : 21;
  const rightBoxWidth = 86;
  const leftBoxWidth = contentWidth - rightBoxWidth - 4;

  // Left Metadata Card
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.setFillColor(248, 250, 252);
  doc.rect(marginX, boxY, leftBoxWidth, boxHeight, 'FD');

  const metaPairs: Array<[string, string]> = [
    ['Periode Pengiriman', periodLabel],
    ['No. Dokumen', `${docNo}   |   Tanggal Cetak: ${printDateLabel}`],
    ['Diajukan Oleh', preparedBy],
    [
      'Catatan / Cakupan',
      financeNote || options.filterSummary || `Seluruh pengiriman ${accountTitle} periode terpilih`,
    ],
  ];

  let my = boxY + 4.8;
  metaPairs.forEach(([lbl, val]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(lbl, marginX + 3, my);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const maxValW = leftBoxWidth - 38;
    const clippedVal = doc.splitTextToSize(`: ${val}`, maxValW)[0] || `: ${val}`;
    doc.text(clippedVal, marginX + 33, my);
    my += isCorporate ? 5.2 : 4.6;
  });

  // Right Billing Summary Box
  const rightBoxX = marginX + leftBoxWidth + 4;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.rect(rightBoxX, boxY, rightBoxWidth, boxHeight, 'FD');

  const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = isCorporate
    ? [
        { label: 'Jumlah Resi', value: `${summary.totalResi.toLocaleString('id-ID')} resi` },
        { label: 'Total Ongkir', value: formatRupiahId(summary.totalOngkir) },
        { label: 'Total Asuransi', value: formatRupiahId(summary.totalAsuransi) },
        { label: 'TOTAL TAGIHAN', value: formatRupiahId(summary.grandTotal), bold: true },
      ]
    : [
        { label: 'Jumlah Resi', value: `${summary.totalResi.toLocaleString('id-ID')} resi` },
        {
          label: 'Rata-rata / Resi',
          value: formatRupiahId(
            summary.totalResi > 0 ? Math.round(summary.totalOngkir / summary.totalResi) : 0
          ),
        },
        { label: 'TOTAL TAGIHAN', value: formatRupiahId(summary.totalOngkir), bold: true },
      ];

  const rowH = boxHeight / summaryRows.length;
  summaryRows.forEach((sr, i) => {
    const ry = boxY + i * rowH;
    if (sr.bold) {
      doc.setFillColor(226, 232, 240);
      doc.rect(rightBoxX, ry, rightBoxWidth, rowH, 'F');
      doc.setDrawColor(30, 41, 59);
      doc.setLineWidth(0.3);
      doc.line(rightBoxX, ry, rightBoxX + rightBoxWidth, ry);
    } else if (i > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(rightBoxX, ry, rightBoxX + rightBoxWidth, ry);
    }

    const textY = ry + rowH * 0.66;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sr.bold ? 8.2 : 7.5);
    doc.setTextColor(sr.bold ? 15 : 71, sr.bold ? 23 : 85, sr.bold ? 42 : 105);
    doc.text(sr.label, rightBoxX + 3, textY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(sr.bold ? 9 : 8);
    doc.setTextColor(15, 23, 42);
    doc.text(sr.value, rightBoxX + rightBoxWidth - 3, textY, { align: 'right' });
  });

  // Outer frame for right summary box
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.rect(rightBoxX, boxY, rightBoxWidth, boxHeight, 'S');

  // 3. Itemized Bordered Table
  const head = isCorporate
    ? [
        [
          'No',
          'Tanggal',
          'No. Resi',
          'Deskripsi Pengiriman',
          'Layanan',
          'Penerima',
          'Kota Tujuan',
          'Status Tagihan',
          'Ongkir',
          'Asuransi',
          'Total',
        ],
      ]
    : [
        [
          'No',
          'Tanggal',
          'No. Resi',
          'Deskripsi Pengiriman',
          'Layanan',
          'Penerima',
          'Tujuan',
          'Pengirim',
          'Ongkir',
        ],
      ];

  const body = summary.records.map((rec, idx) => {
    const resiText = cleanResi(rec.no_resi);
    const tglText = formatIndonesianDateShort(rec.tanggal);
    const descText = (rec.deskripsi || '').trim() || '-';
    const layananText = (rec.layanan || '').trim() || '-';
    const penerimaText = (rec.nama_tujuan || '').trim() || '-';
    const tujuanText = (rec.alamat_tujuan || '').trim() || '-';
    const ongkir = Number(rec.nominal) || 0;

    if (isCorporate) {
      const asuransi = Number(rec.asuransi) || 0;
      const statusText = (rec.status_pembayaran || '').trim() || 'Belum Ada Tagihan';
      return [
        String(idx + 1),
        tglText,
        resiText,
        descText,
        layananText,
        penerimaText,
        tujuanText,
        statusText,
        formatRupiahId(ongkir),
        asuransi > 0 ? formatRupiahId(asuransi) : '-',
        formatRupiahId(ongkir + asuransi),
      ];
    }

    const pengirimText = (rec.nama_pengirim || '').trim() || '-';
    return [
      String(idx + 1),
      tglText,
      resiText,
      descText,
      layananText,
      penerimaText,
      tujuanText,
      pengirimText,
      formatRupiahId(ongkir),
    ];
  });

  const foot = isCorporate
    ? [
        [
          {
            content: `TOTAL TAGIHAN (${summary.totalResi.toLocaleString('id-ID')} RESI)`,
            colSpan: 8,
            styles: { halign: 'right' as const, fontStyle: 'bold' as const },
          },
          {
            content: formatRupiahId(summary.totalOngkir),
            styles: { halign: 'right' as const, fontStyle: 'bold' as const },
          },
          {
            content: formatRupiahId(summary.totalAsuransi),
            styles: { halign: 'right' as const, fontStyle: 'bold' as const },
          },
          {
            content: formatRupiahId(summary.grandTotal),
            styles: { halign: 'right' as const, fontStyle: 'bold' as const },
          },
        ],
      ]
    : [
        [
          {
            content: `TOTAL TAGIHAN (${summary.totalResi.toLocaleString('id-ID')} RESI)`,
            colSpan: 8,
            styles: { halign: 'right' as const, fontStyle: 'bold' as const },
          },
          {
            content: formatRupiahId(summary.totalOngkir),
            styles: { halign: 'right' as const, fontStyle: 'bold' as const },
          },
        ],
      ];

  const columnStyles: Record<number, any> = isCorporate
    ? {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 20, halign: 'center' },
        2: { cellWidth: 31, font: 'courier', fontSize: 7.2 },
        3: { cellWidth: 46 },
        4: { cellWidth: 16, halign: 'center' },
        5: { cellWidth: 32 },
        6: { cellWidth: 26 },
        7: { cellWidth: 25 },
        8: { cellWidth: 22, halign: 'right' },
        9: { cellWidth: 21, halign: 'right' },
        10: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
      }
    : {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 22, halign: 'center' },
        2: { cellWidth: 35, font: 'courier', fontSize: 7.5 },
        3: { cellWidth: 64 },
        4: { cellWidth: 18, halign: 'center' },
        5: { cellWidth: 36 },
        6: { cellWidth: 31 },
        7: { cellWidth: 31 },
        8: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
      };

  autoTable(doc, {
    startY: boxY + boxHeight + 4,
    margin: { left: marginX, right: marginX, top: 14, bottom: 16 },
    head,
    body,
    foot,
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      cellPadding: { top: 2, right: 2.2, bottom: 2, left: 2.2 },
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.6,
      lineColor: [51, 65, 85],
      lineWidth: 0.25,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    footStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8,
      lineColor: [30, 41, 59],
      lineWidth: 0.3,
    },
    columnStyles,
  });

  // 4. Formal Finance Sign-Off Block (kept unbroken on last page)
  let finalY = ((doc as any).lastAutoTable?.finalY || boxY + boxHeight + 20) + 8;
  if (pageHeight - finalY < 36) {
    doc.addPage();
    finalY = 20;
  }

  const sigLabels: Array<[string, string]> = [
    ['Diajukan Oleh,', preparedBy],
    ['Diperiksa Oleh,', 'Tim Finance'],
    ['Disetujui Oleh,', 'Finance Manager'],
  ];

  const sigColWidth = contentWidth / 3;
  sigLabels.forEach(([heading, roleName], idx) => {
    const cx = marginX + sigColWidth * idx + sigColWidth / 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(heading, cx, finalY, { align: 'center' });

    const lineY = finalY + 19;
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.line(cx - 28, lineY, cx + 28, lineY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(roleName, cx, lineY + 4, { align: 'center' });
  });

  // 5. Consistent Footer with Page Numbers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 10.5, pageWidth - marginX, pageHeight - 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `CHOCOCHIPS · ${docNo} · Rekap Tagihan ${accountTitle} (${periodLabel})`,
      marginX,
      pageHeight - 6.8
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, pageHeight - 6.8, {
      align: 'right',
    });
  }

  const filename = buildExportFilename(
    options.sheetTab,
    summary.effectiveStartDate,
    summary.effectiveEndDate,
    'pdf'
  );
  doc.save(filename);
  return filename;
}

/**
 * Main entry point: Export Finance-grade JNE Billing Statement (PDF or Excel).
 * Runs 100% client-side on already-loaded records (0 byte extra Supabase/GAS egress).
 */
export async function exportJneBillingStatement(
  options: JneBillingExportOptions
): Promise<{ filename: string; summary: JneBillingSummary }> {
  const summary = prepareJneBillingData(options.records, options.startDate, options.endDate);
  if (summary.totalResi === 0) {
    throw new Error('Tidak ada data resi JNE pada periode tanggal yang dipilih.');
  }

  const filename =
    options.format === 'pdf'
      ? await exportJneBillingPdf(summary, options)
      : await exportJneBillingExcel(summary, options);

  return { filename, summary };
}
