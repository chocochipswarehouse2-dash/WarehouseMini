import {
  ALL_ONLINE_REPORT_MARKETPLACES,
  CourierGroup,
  getMarketplaceLabel,
  OnlineMarketplace,
  OnlineOrder,
  OnlineOrderItem,
  OnlineWmsStatus,
} from './onlineFulfilmentService';

export interface DailyCutoffMarketplaceRow {
  marketplace: OnlineMarketplace;
  label: string;
  orderCount: number;
  qtyCount: number;
  batchCount: number;
  selesaiCount: number;
  pickupCount: number;
  processingCount: number;
  exceptionCount: number;
}

export interface DailyCutoffCourierRow {
  courierGroup: CourierGroup;
  label: string;
  orderCount: number;
  qtyCount: number;
}

export interface DailyCutoffReportItem {
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  item_type: 'sale' | 'gift' | 'packaging';
}

export interface DailyCutoffReportSummary {
  reportDate: string;
  selectedMarketplaces: OnlineMarketplace[];
  includeCancelledOrReturned: boolean;
  orders: OnlineOrder[];
  totalOrders: number;
  totalProductQty: number;
  totalItemLines: number;
  totalBatches: number;
  byMarketplace: DailyCutoffMarketplaceRow[];
  byCourierGroup: DailyCutoffCourierRow[];
  byStatus: Record<
    | 'processing'
    | 'packed'
    | 'ready_pickup'
    | 'handed_over'
    | 'pending'
    | 'hold'
    | 'check'
    | 'cancelled'
    | 'returned',
    number
  >;
}

export interface DailyCutoffExportOptions {
  preparedBy?: string;
  cutoffNote?: string;
  printedAt?: Date;
}

const MARKETPLACE_ORDER: OnlineMarketplace[] = [...ALL_ONLINE_REPORT_MARKETPLACES];

const COURIER_GROUP_LABELS: Record<CourierGroup, string> = {
  INSTAN: 'Instan',
  SAMEDAY: 'Same Day',
  SPX_STANDARD: 'SPX Standard',
  JNE: 'JNE',
  LAINNYA: 'Lainnya',
};

const COURIER_GROUP_ORDER: CourierGroup[] = [
  'INSTAN',
  'SAMEDAY',
  'SPX_STANDARD',
  'JNE',
  'LAINNYA',
];

const MONTHS_ID_SHORT = [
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

export function formatCutoffDateId(isoDate: string): string {
  const clean = String(isoDate || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!m) return clean || '-';
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${m[3]} ${MONTHS_ID_SHORT[monthIdx]} ${m[1]}`;
}

export function formatPrintTimestampWib(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
    return `${parts} WIB`;
  } catch {
    return `${date.toLocaleString('id-ID')} WIB`;
  }
}

export function formatWmsStatusLabel(status: OnlineWmsStatus | string): string {
  switch (status) {
    case 'processing':
      return 'Sedang Diproses';
    case 'packed':
      return 'Sudah Dipacking';
    case 'ready_pickup':
      return 'Menunggu Pickup';
    case 'handed_over':
      return 'Selesai';
    case 'pending':
      return 'Pending';
    case 'hold':
      return 'On Hold';
    case 'check':
      return 'Perlu Dicek';
    case 'cancelled':
      return 'Batal';
    case 'returned':
      return 'Pengembalian';
    case 'preorder':
      return 'Pre-Order';
    case 'new':
      return 'Siap Diproses';
    default:
      return String(status || '-');
  }
}

export function getDisplayChannelLabel(order: OnlineOrder): string {
  const mp = String(order.marketplace || 'shopee').trim().toLowerCase();
  if (mp === 'tiktok') {
    const src = String(order.order_source || '').trim().toLowerCase();
    if (src === 'tokopedia') return 'Tokopedia';
    return 'TikTok';
  }
  return getMarketplaceLabel(mp);
}

/**
 * Mengambil item laporan tanpa menyertakan kolom lokasi picking & mengecualikan kemasan non-SKU
 * agar total qty produk tetap akurat.
 */
export function getReportableItems(order: OnlineOrder): DailyCutoffReportItem[] {
  const rawItems: OnlineOrderItem[] = Array.isArray(order.items) ? order.items : [];
  const nonPackaging = rawItems.filter((it) => it && it.item_type !== 'packaging');
  const chosen = nonPackaging.length > 0 ? nonPackaging : rawItems;
  return chosen.map((it) => ({
    sku: String(it.sku || it.sku_raw || '-').trim().toUpperCase(),
    nama_produk: String(it.nama_produk || it.sku || '-').trim(),
    size: String(it.size || '').trim(),
    qty: Math.max(0, Number(it.qty) || 0),
    item_type: it.item_type || 'sale',
  }));
}

export function formatProductDisplaySize(size?: string): string {
  const sz = String(size || '').trim();
  if (!sz || sz === '-' || sz.toUpperCase() === 'DEFAULT') return '-';
  return sz;
}

export function formatProductNameSize(item: Pick<DailyCutoffReportItem, 'nama_produk' | 'size'>): string {
  const name = String(item.nama_produk || '-').trim();
  const sz = String(item.size || '').trim();
  if (!sz || sz === '-' || sz.toUpperCase() === 'DEFAULT') return name;
  if (name.toUpperCase().includes(`(${sz.toUpperCase()})`)) return name;
  return `${name} (${sz})`;
}

export function prepareDailyCutoffReportData(
  orders: OnlineOrder[],
  options: {
    reportDate: string;
    selectedMarketplaces: OnlineMarketplace[];
    includeCancelledOrReturned?: boolean;
  }
): DailyCutoffReportSummary {
  const selectedMarketplaces =
    options.selectedMarketplaces.length > 0
      ? [...options.selectedMarketplaces]
      : [...MARKETPLACE_ORDER];
  const mpSet = new Set(selectedMarketplaces.map((m) => String(m).trim().toLowerCase()));
  const mpRank = new Map<string, number>();
  MARKETPLACE_ORDER.forEach((m, idx) => mpRank.set(m, idx));

  const filtered = orders
    .filter((o) => mpSet.has(String(o.marketplace || 'shopee').trim().toLowerCase()))
    .sort((a, b) => {
      const ma = String(a.marketplace || 'shopee').trim().toLowerCase();
      const mb = String(b.marketplace || 'shopee').trim().toLowerCase();
      const ra = mpRank.get(ma) ?? 99;
      const rb = mpRank.get(mb) ?? 99;
      if (ra !== rb) return ra - rb;

      const sa = typeof a.daily_seq_no === 'number' ? a.daily_seq_no : Number.MAX_SAFE_INTEGER;
      const sb = typeof b.daily_seq_no === 'number' ? b.daily_seq_no : Number.MAX_SAFE_INTEGER;
      if (sa !== sb) return sa - sb;

      return String(a.order_no || '').localeCompare(String(b.order_no || ''));
    });

  const byStatus: DailyCutoffReportSummary['byStatus'] = {
    processing: 0,
    packed: 0,
    ready_pickup: 0,
    handed_over: 0,
    pending: 0,
    hold: 0,
    check: 0,
    cancelled: 0,
    returned: 0,
  };

  const mpAcc = new Map<
    string,
    {
      row: DailyCutoffMarketplaceRow;
      batches: Set<string>;
    }
  >();
  for (const mp of selectedMarketplaces) {
    const key = String(mp).trim().toLowerCase();
    mpAcc.set(key, {
      row: {
        marketplace: key,
        label: getMarketplaceLabel(key),
        orderCount: 0,
        qtyCount: 0,
        batchCount: 0,
        selesaiCount: 0,
        pickupCount: 0,
        processingCount: 0,
        exceptionCount: 0,
      },
      batches: new Set<string>(),
    });
  }

  const courierAcc = new Map<CourierGroup, DailyCutoffCourierRow>();
  for (const cg of COURIER_GROUP_ORDER) {
    courierAcc.set(cg, {
      courierGroup: cg,
      label: COURIER_GROUP_LABELS[cg],
      orderCount: 0,
      qtyCount: 0,
    });
  }

  const globalBatches = new Set<string>();
  let totalProductQty = 0;
  let totalItemLines = 0;

  for (const ord of filtered) {
    const mp = String(ord.marketplace || 'shopee').trim().toLowerCase();
    const items = getReportableItems(ord);
    const orderQty = items.reduce((s, it) => s + (it.item_type === 'packaging' ? 0 : it.qty), 0);
    totalProductQty += orderQty;
    totalItemLines += items.length;

    const batchId = String(ord.batch_id || '').trim();
    if (batchId) globalBatches.add(batchId);

    if (ord.wms_status in byStatus) {
      byStatus[ord.wms_status as keyof typeof byStatus] += 1;
    }

    const mpEntry = mpAcc.get(mp);
    if (mpEntry) {
      mpEntry.row.orderCount += 1;
      mpEntry.row.qtyCount += orderQty;
      if (batchId) mpEntry.batches.add(batchId);
      if (ord.wms_status === 'handed_over') mpEntry.row.selesaiCount += 1;
      else if (ord.wms_status === 'ready_pickup') mpEntry.row.pickupCount += 1;
      else if (ord.wms_status === 'processing' || ord.wms_status === 'packed')
        mpEntry.row.processingCount += 1;
      else mpEntry.row.exceptionCount += 1;
    }

    const cg: CourierGroup =
      ord.courier_group && COURIER_GROUP_LABELS[ord.courier_group]
        ? ord.courier_group
        : 'LAINNYA';
    const cgEntry = courierAcc.get(cg)!;
    cgEntry.orderCount += 1;
    cgEntry.qtyCount += orderQty;
  }

  const byMarketplace: DailyCutoffMarketplaceRow[] = Array.from(mpAcc.values()).map((entry) => ({
    ...entry.row,
    batchCount: entry.batches.size,
  }));

  const byCourierGroup: DailyCutoffCourierRow[] = COURIER_GROUP_ORDER.map((cg) => courierAcc.get(cg)!);

  return {
    reportDate: options.reportDate,
    selectedMarketplaces,
    includeCancelledOrReturned: Boolean(options.includeCancelledOrReturned),
    orders: filtered,
    totalOrders: filtered.length,
    totalProductQty,
    totalItemLines,
    totalBatches: globalBatches.size,
    byMarketplace,
    byCourierGroup,
    byStatus,
  };
}

function buildScopeLabel(selectedMarketplaces: OnlineMarketplace[]): string {
  if (selectedMarketplaces.length >= ALL_ONLINE_REPORT_MARKETPLACES.length) {
    return 'Semua Kanal (Shopee, TikTok/Tokopedia, Website, WooCommerce, Lazada)';
  }
  return selectedMarketplaces.map((m) => getMarketplaceLabel(m)).join(', ');
}

function buildScopeSlug(selectedMarketplaces: OnlineMarketplace[]): string {
  if (selectedMarketplaces.length >= ALL_ONLINE_REPORT_MARKETPLACES.length) {
    return 'SemuaKanal';
  }
  return selectedMarketplaces
    .map((m) => getMarketplaceLabel(m).replace(/[^A-Za-z0-9]+/g, ''))
    .join('_');
}

function buildExportFilename(
  reportDate: string,
  selectedMarketplaces: OnlineMarketplace[],
  ext: 'xlsx' | 'pdf'
): string {
  const dateCompact = String(reportDate || '').replace(/-/g, '') || 'HariIni';
  const slug = buildScopeSlug(selectedMarketplaces);
  return `Rekap_CutOff_Pesanan_${dateCompact}_${slug}.${ext}`;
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
 * Export Rekap Laporan Cut-Off Harian ke Excel (.xlsx via ExcelJS)
 * 2 Sheet: `Ringkasan Cut-Off` & `Detail Pesanan` — TANPA kolom lokasi picking.
 */
export async function exportDailyCutoffReportExcel(
  summary: DailyCutoffReportSummary,
  options: DailyCutoffExportOptions = {}
): Promise<string> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  const preparedBy = (options.preparedBy || 'Admin Operasional').trim();
  const cutoffNote = (options.cutoffNote || '').trim();
  const printedAtLabel = formatPrintTimestampWib(options.printedAt || new Date());
  const dateLabel = formatCutoffDateId(summary.reportDate);
  const scopeLabel = buildScopeLabel(summary.selectedMarketplaces);

  workbook.creator = preparedBy;
  workbook.created = options.printedAt || new Date();

  const thinBorderColor = { argb: 'FFCBD5E1' };
  const darkBorderColor = { argb: 'FF1E293B' };
  const cellBorder = {
    top: { style: 'thin' as const, color: thinBorderColor },
    left: { style: 'thin' as const, color: thinBorderColor },
    bottom: { style: 'thin' as const, color: thinBorderColor },
    right: { style: 'thin' as const, color: thinBorderColor },
  };
  const headerFill = {
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: 'FF1E293B' },
  };
  const subtotalFill = {
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: 'FFF1F5F9' },
  };

  // =========================================================================
  // SHEET 1: RINGKASAN CUT-OFF
  // =========================================================================
  const wsSummary = workbook.addWorksheet('Ringkasan Cut-Off', {
    views: [{ showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.45, right: 0.45, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 },
    },
  });

  wsSummary.columns = [
    { key: 'c1', width: 24 },
    { key: 'c2', width: 15 },
    { key: 'c3', width: 14 },
    { key: 'c4', width: 13 },
    { key: 'c5', width: 14 },
    { key: 'c6', width: 17 },
    { key: 'c7', width: 17 },
    { key: 'c8', width: 18 },
  ];

  wsSummary.mergeCells('A1:H1');
  wsSummary.getCell('A1').value = 'CHOCOCHIPS WAREHOUSE — LAPORAN CUT-OFF HARIAN PESANAN DIPROSES';
  wsSummary.getCell('A1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  wsSummary.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' };
  wsSummary.getRow(1).height = 24;

  wsSummary.mergeCells('A2:H2');
  wsSummary.getCell('A2').value = summary.includeCancelledOrReturned
    ? 'Rekap seluruh pesanan yang diproses pada tanggal cut-off (termasuk Batal / Retur, tanpa kolom lokasi picking).'
    : 'Rekap pesanan yang diproses pada tanggal cut-off di luar status Batal / Retur (tanpa kolom lokasi picking).';
  wsSummary.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
  wsSummary.getRow(2).height = 17;

  const metaRows: Array<[string, string, string, string]> = [
    ['Tanggal Cut-Off', dateLabel, 'Waktu Cetak', printedAtLabel],
    ['Cakupan Kanal', scopeLabel, 'Disiapkan Oleh', preparedBy],
    [
      'Total Pesanan / Qty',
      `${summary.totalOrders.toLocaleString('id-ID')} pesanan · ${summary.totalProductQty.toLocaleString('id-ID')} pcs (${summary.totalBatches} batch)`,
      'Catatan Cut-Off',
      cutoffNote || '-',
    ],
  ];

  metaRows.forEach((m, idx) => {
    const rNum = 4 + idx;
    wsSummary.mergeCells(`B${rNum}:D${rNum}`);
    wsSummary.mergeCells(`F${rNum}:H${rNum}`);
    wsSummary.getCell(`A${rNum}`).value = m[0];
    wsSummary.getCell(`B${rNum}`).value = m[1];
    wsSummary.getCell(`E${rNum}`).value = m[2];
    wsSummary.getCell(`F${rNum}`).value = m[3];
    wsSummary.getCell(`A${rNum}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
    wsSummary.getCell(`E${rNum}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
    wsSummary.getCell(`B${rNum}`).font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
    wsSummary.getCell(`F${rNum}`).font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
    for (let c = 1; c <= 8; c++) {
      const cell = wsSummary.getRow(rNum).getCell(c);
      cell.fill = subtotalFill;
      cell.border = cellBorder;
      cell.alignment = { vertical: 'middle', wrapText: true };
    }
    wsSummary.getRow(rNum).height = 20;
  });

  // Table 1: Rekap per Kanal
  const mpTitleRow = 8;
  wsSummary.mergeCells(`A${mpTitleRow}:H${mpTitleRow}`);
  wsSummary.getCell(`A${mpTitleRow}`).value = '1. REKAPITULASI PER KANAL PENJUALAN';
  wsSummary.getCell(`A${mpTitleRow}`).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsSummary.getRow(mpTitleRow).height = 20;

  const mpHeaderRow = mpTitleRow + 1;
  const mpHeaders = [
    'Kanal Penjualan',
    'Jml Pesanan',
    'Total Qty (Pcs)',
    'Jml Batch',
    'Selesai',
    'Menunggu Pickup',
    'Sedang Diproses',
    'Batal / Retur / Kendala',
  ];
  mpHeaders.forEach((h, idx) => {
    const cell = wsSummary.getRow(mpHeaderRow).getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = headerFill;
    cell.border = cellBorder;
    cell.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'center', wrapText: true };
  });
  wsSummary.getRow(mpHeaderRow).height = 22;

  const mpStartRow = mpHeaderRow + 1;
  summary.byMarketplace.forEach((m, idx) => {
    const r = mpStartRow + idx;
    const row = wsSummary.getRow(r);
    row.values = [
      m.label,
      m.orderCount,
      m.qtyCount,
      m.batchCount,
      m.selesaiCount,
      m.pickupCount,
      m.processingCount,
      m.exceptionCount,
    ];
    row.height = 19;
    for (let c = 1; c <= 8; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10, bold: c === 1, color: { argb: 'FF0F172A' } };
      cell.border = cellBorder;
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
      if (c > 1) cell.numFmt = '#,##0';
    }
  });

  const mpEndRow = mpStartRow + Math.max(0, summary.byMarketplace.length - 1);
  const mpTotalRow = mpEndRow + 1;
  wsSummary.getCell(`A${mpTotalRow}`).value = 'TOTAL KESELURUHAN';
  ['B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((col) => {
    wsSummary.getCell(`${col}${mpTotalRow}`).value =
      summary.byMarketplace.length > 0
        ? { formula: `SUM(${col}${mpStartRow}:${col}${mpEndRow})` }
        : 0;
  });
  for (let c = 1; c <= 8; c++) {
    const cell = wsSummary.getRow(mpTotalRow).getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = subtotalFill;
    cell.border = {
      ...cellBorder,
      top: { style: 'medium' as const, color: darkBorderColor },
      bottom: { style: 'medium' as const, color: darkBorderColor },
    };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
    if (c > 1) cell.numFmt = '#,##0';
  }
  wsSummary.getRow(mpTotalRow).height = 21;

  // Table 2: Rekap per Grup Ekspedisi
  const cgTitleRow = mpTotalRow + 2;
  wsSummary.mergeCells(`A${cgTitleRow}:C${cgTitleRow}`);
  wsSummary.getCell(`A${cgTitleRow}`).value = '2. REKAPITULASI PER GRUP EKSPEDISI';
  wsSummary.getCell(`A${cgTitleRow}`).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsSummary.getRow(cgTitleRow).height = 20;

  const cgHeaderRow = cgTitleRow + 1;
  ['Grup Ekspedisi', 'Jml Pesanan', 'Total Qty (Pcs)'].forEach((h, idx) => {
    const cell = wsSummary.getRow(cgHeaderRow).getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = headerFill;
    cell.border = cellBorder;
    cell.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'center' };
  });
  wsSummary.getRow(cgHeaderRow).height = 21;

  const cgStartRow = cgHeaderRow + 1;
  summary.byCourierGroup.forEach((cg, idx) => {
    const r = cgStartRow + idx;
    const row = wsSummary.getRow(r);
    row.getCell(1).value = cg.label;
    row.getCell(2).value = cg.orderCount;
    row.getCell(3).value = cg.qtyCount;
    row.height = 19;
    for (let c = 1; c <= 3; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10, bold: c === 1, color: { argb: 'FF0F172A' } };
      cell.border = cellBorder;
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
      if (c > 1) cell.numFmt = '#,##0';
    }
  });
  const cgEndRow = cgStartRow + summary.byCourierGroup.length - 1;
  const cgTotalRow = cgEndRow + 1;
  wsSummary.getCell(`A${cgTotalRow}`).value = 'TOTAL';
  wsSummary.getCell(`B${cgTotalRow}`).value = { formula: `SUM(B${cgStartRow}:B${cgEndRow})` };
  wsSummary.getCell(`C${cgTotalRow}`).value = { formula: `SUM(C${cgStartRow}:C${cgEndRow})` };
  for (let c = 1; c <= 3; c++) {
    const cell = wsSummary.getRow(cgTotalRow).getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = subtotalFill;
    cell.border = {
      ...cellBorder,
      top: { style: 'medium' as const, color: darkBorderColor },
      bottom: { style: 'medium' as const, color: darkBorderColor },
    };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
    if (c > 1) cell.numFmt = '#,##0';
  }
  wsSummary.getRow(cgTotalRow).height = 20;

  // Signature block (3 columns)
  const sigTop = cgTotalRow + 3;
  const sigSpecs: Array<[string, string, string, string]> = [
    ['A', 'B', 'Disiapkan Oleh,', preparedBy],
    ['D', 'E', 'Diperiksa Oleh,', 'PIC Gudang'],
    ['G', 'H', 'Diketahui Oleh,', 'Manager Operasional'],
  ];
  sigSpecs.forEach(([sCol, eCol, title, role]) => {
    wsSummary.mergeCells(`${sCol}${sigTop}:${eCol}${sigTop}`);
    const tCell = wsSummary.getCell(`${sCol}${sigTop}`);
    tCell.value = title;
    tCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
    tCell.alignment = { vertical: 'middle', horizontal: 'center' };

    wsSummary.mergeCells(`${sCol}${sigTop + 4}:${eCol}${sigTop + 4}`);
    const rCell = wsSummary.getCell(`${sCol}${sigTop + 4}`);
    rCell.value = `( ${role} )`;
    rCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
    rCell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // =========================================================================
  // SHEET 2: DETAIL PESANAN (13 KOLOM — SKU, NAMA PRODUK, SIZE, QTY TERPISAH)
  // =========================================================================
  const wsDetail = workbook.addWorksheet('Detail Pesanan', {
    views: [{ state: 'frozen', ySplit: 5, showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.25, footer: 0.25 },
      printTitlesRow: '5:5',
    },
  });

  wsDetail.columns = [
    { key: 'no', width: 5.5 },
    { key: 'kanal', width: 13 },
    { key: 'urut', width: 8.5 },
    { key: 'batch', width: 23 },
    { key: 'order_no', width: 22 },
    { key: 'resi', width: 21 },
    { key: 'ekspedisi', width: 17 },
    { key: 'penerima', width: 22 },
    { key: 'sku', width: 18 },
    { key: 'produk', width: 32 },
    { key: 'size', width: 9 },
    { key: 'qty', width: 8 },
    { key: 'status', width: 16 },
  ];

  wsDetail.mergeCells('A1:M1');
  wsDetail.getCell('A1').value = `DETAIL PESANAN DIPROSES CUT-OFF — ${dateLabel.toUpperCase()}`;
  wsDetail.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  wsDetail.getRow(1).height = 22;

  wsDetail.mergeCells('A2:M2');
  wsDetail.getCell('A2').value = `Kanal: ${scopeLabel}   |   Total: ${summary.totalOrders} Pesanan · ${summary.totalProductQty} Pcs   |   Dicetak: ${printedAtLabel}`;
  wsDetail.getCell('A2').font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
  wsDetail.getRow(2).height = 17;

  wsDetail.mergeCells('A3:M3');
  wsDetail.getCell('A3').value = cutoffNote
    ? `Catatan: ${cutoffNote}`
    : summary.includeCancelledOrReturned
      ? 'Tanpa kolom lokasi picking · Mencakup seluruh pesanan yang diproses pada tanggal cut-off termasuk Batal / Retur.'
      : 'Tanpa kolom lokasi picking · Pesanan yang diproses pada tanggal cut-off di luar status Batal / Retur.';
  wsDetail.getCell('A3').font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF64748B' } };
  wsDetail.getRow(3).height = 16;

  const detailHeaderRow = 5;
  const detailHeaders = [
    'No',
    'Kanal',
    'Urut',
    'Kode Batch',
    'No. Pesanan',
    'No. Resi',
    'Ekspedisi',
    'Penerima & Kota',
    'SKU',
    'Nama Produk',
    'Size',
    'Qty',
    'Status WMS',
  ];
  detailHeaders.forEach((h, idx) => {
    const cell = wsDetail.getRow(detailHeaderRow).getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = headerFill;
    cell.border = cellBorder;
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 0 || idx === 2 || idx === 10 || idx === 11 ? 'center' : 'left',
      wrapText: true,
    };
  });
  wsDetail.getRow(detailHeaderRow).height = 22;

  let curRow = detailHeaderRow + 1;
  const firstDataRow = curRow;
  let orderCounter = 0;

  for (const ord of summary.orders) {
    orderCounter += 1;
    const rawItems = getReportableItems(ord);
    const items: DailyCutoffReportItem[] =
      rawItems.length > 0
        ? rawItems
        : [{ sku: '-', nama_produk: '-', size: '', qty: 0, item_type: 'sale' }];
    const channelLabel = getDisplayChannelLabel(ord);
    const seqText = typeof ord.daily_seq_no === 'number' ? `#${ord.daily_seq_no}` : '-';
    const batchText = ord.batch_id || '-';
    const resiText = ord.tracking_no || '-';
    const courierText = ord.courier_name || COURIER_GROUP_LABELS[ord.courier_group] || '-';
    const recipientText = [ord.recipient_name || ord.buyer_username || '-', ord.city || '']
      .filter(Boolean)
      .join(' · ');
    const statusLabel = formatWmsStatusLabel(ord.wms_status);
    const zebraFill =
      orderCounter % 2 === 0
        ? { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF8FAFC' } }
        : undefined;

    items.forEach((it, itemIdx) => {
      const row = wsDetail.getRow(curRow);
      row.values = [
        itemIdx === 0 ? orderCounter : '',
        itemIdx === 0 ? channelLabel : '',
        itemIdx === 0 ? seqText : '',
        itemIdx === 0 ? batchText : '',
        String(ord.order_no || '-'),
        itemIdx === 0 ? String(resiText) : '',
        itemIdx === 0 ? courierText : '',
        itemIdx === 0 ? recipientText : '',
        String(it.sku || '-'),
        String(it.nama_produk || '-'),
        formatProductDisplaySize(it.size),
        it.item_type === 'packaging' ? 0 : it.qty,
        itemIdx === 0 ? statusLabel : '',
      ];
      row.height = 19;

      for (let c = 1; c <= 13; c++) {
        const cell = row.getCell(c);
        cell.font = {
          name: c === 4 || c === 5 || c === 6 || c === 9 ? 'Consolas' : 'Calibri',
          size: c === 4 || c === 5 || c === 6 || c === 9 ? 9 : 9.5,
          bold: c === 1 || c === 3 || c === 12,
          color: { argb: 'FF0F172A' },
        };
        cell.border = cellBorder;
        if (zebraFill) cell.fill = zebraFill;
        if (c === 5 || c === 6 || c === 9) {
          cell.numFmt = '@';
        }
        if (c === 12) {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (c === 1 || c === 3 || c === 11) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: c === 8 || c === 10 };
        }
      }
      curRow += 1;
    });
  }

  const lastDataRow = curRow - 1;
  wsDetail.mergeCells(`A${curRow}:K${curRow}`);
  wsDetail.getCell(`A${curRow}`).value = `TOTAL (${summary.totalOrders.toLocaleString('id-ID')} PESANAN · ${summary.totalBatches} BATCH)`;
  wsDetail.getCell(`L${curRow}`).value =
    lastDataRow >= firstDataRow ? { formula: `SUM(L${firstDataRow}:L${lastDataRow})` } : 0;
  wsDetail.getCell(`M${curRow}`).value = `${summary.totalProductQty.toLocaleString('id-ID')} pcs`;

  for (let c = 1; c <= 13; c++) {
    const cell = wsDetail.getRow(curRow).getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = subtotalFill;
    cell.border = {
      ...cellBorder,
      top: { style: 'medium' as const, color: darkBorderColor },
      bottom: { style: 'medium' as const, color: darkBorderColor },
    };
    cell.alignment = { vertical: 'middle', horizontal: c === 12 || c === 13 ? 'center' : 'right' };
    if (c === 12) cell.numFmt = '#,##0';
  }
  wsDetail.getRow(curRow).height = 22;

  const noteRow = curRow + 2;
  wsDetail.mergeCells(`A${noteRow}:M${noteRow}`);
  wsDetail.getCell(`A${noteRow}`).value =
    '* Item kemasan non-SKU (mis. paperbag) tidak dihitung dalam total qty produk. Lokasi picking sengaja dikecualikan sesuai standar rekap cut-off.';
  wsDetail.getCell(`A${noteRow}`).font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF64748B' } };

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = buildExportFilename(summary.reportDate, summary.selectedMarketplaces, 'xlsx');
  triggerBrowserDownload(blob, filename);
  return filename;
}

/**
 * Export Rekap Laporan Cut-Off Harian ke PDF (.pdf via jsPDF + jspdf-autotable)
 * Landscape A4 (297 x 210 mm, konten 273 mm) — TANPA kolom lokasi picking.
 */
export async function exportDailyCutoffReportPdf(
  summary: DailyCutoffReportSummary,
  options: DailyCutoffExportOptions = {}
): Promise<string> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = (autoTableModule as any).default || (autoTableModule as any).autoTable;

  const preparedBy = (options.preparedBy || 'Admin Operasional').trim();
  const cutoffNote = (options.cutoffNote || '').trim();
  const printedAtLabel = formatPrintTimestampWib(options.printedAt || new Date());
  const dateLabel = formatCutoffDateId(summary.reportDate);
  const scopeLabel = buildScopeLabel(summary.selectedMarketplaces);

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

  // 1. Corporate Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text('CHOCOCHIPS WAREHOUSE', marginX, 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Operasional Fulfilment Pesanan Online', marginX, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('LAPORAN CUT-OFF HARIAN PESANAN DIPROSES', pageWidth - marginX, 13.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Tanggal Cut-Off: ${dateLabel}   |   Dicetak: ${printedAtLabel}`, pageWidth - marginX, 18, {
    align: 'right',
  });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, 20.5, pageWidth - marginX, 20.5);

  // 2. Metadata & KPI Box
  const boxY = 23;
  const boxH = 22;
  const rightW = 104;
  const leftW = contentWidth - rightW - 4;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.setFillColor(248, 250, 252);
  doc.rect(marginX, boxY, leftW, boxH, 'FD');

  const metaLines: Array<[string, string]> = [
    ['Cakupan Kanal', scopeLabel],
    [
      'Kriteria Data',
      summary.includeCancelledOrReturned
        ? 'Seluruh pesanan diproses pada tanggal cut-off termasuk Batal / Retur (tanpa lokasi picking)'
        : 'Pesanan diproses pada tanggal cut-off di luar Batal / Retur (tanpa lokasi picking)',
    ],
    ['Disiapkan Oleh', `${preparedBy}${cutoffNote ? `   |   Catatan: ${cutoffNote}` : ''}`],
  ];
  let my = boxY + 5.2;
  metaLines.forEach(([lbl, val]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(lbl, marginX + 3, my);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const clipped = doc.splitTextToSize(`: ${val}`, leftW - 31)[0] || `: ${val}`;
    doc.text(clipped, marginX + 28, my);
    my += 5.8;
  });

  // Right KPI Box
  const rightX = marginX + leftW + 4;
  doc.setFillColor(255, 255, 255);
  doc.rect(rightX, boxY, rightW, boxH, 'FD');

  const cancelReturnCount = summary.byStatus.cancelled + summary.byStatus.returned;
  const kpiCells: Array<[string, string]> = [
    ['Total Pesanan', `${summary.totalOrders.toLocaleString('id-ID')} pesanan`],
    ['Total Qty Produk', `${summary.totalProductQty.toLocaleString('id-ID')} pcs`],
    ['Total Batch', `${summary.totalBatches.toLocaleString('id-ID')} batch`],
    [
      cancelReturnCount > 0 ? 'Selesai / Pickup / Batal' : 'Selesai / Pickup',
      cancelReturnCount > 0
        ? `${summary.byStatus.handed_over} · ${summary.byStatus.ready_pickup} · ${cancelReturnCount} btl`
        : `${summary.byStatus.handed_over} selesai · ${summary.byStatus.ready_pickup} pickup`,
    ],
  ];
  kpiCells.forEach(([k, v], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = rightX + 3 + col * (rightW / 2 - 1);
    const cy = boxY + 5.2 + row * 10;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(k, cx, cy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(v, cx, cy + 4);
  });

  // 3. Mini Table: Rekap per Kanal
  autoTable(doc, {
    startY: boxY + boxH + 3,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    head: [[
      'Rekap per Kanal',
      'Pesanan',
      'Qty (Pcs)',
      'Batch',
      'Selesai',
      'Menunggu Pickup',
      'Sedang Diproses',
      'Batal / Retur / Kendala',
    ]],
    body: [
      ...summary.byMarketplace.map((m) => [
        m.label,
        m.orderCount.toLocaleString('id-ID'),
        m.qtyCount.toLocaleString('id-ID'),
        m.batchCount.toLocaleString('id-ID'),
        m.selesaiCount.toLocaleString('id-ID'),
        m.pickupCount.toLocaleString('id-ID'),
        m.processingCount.toLocaleString('id-ID'),
        m.exceptionCount.toLocaleString('id-ID'),
      ]),
      [
        'TOTAL',
        summary.totalOrders.toLocaleString('id-ID'),
        summary.totalProductQty.toLocaleString('id-ID'),
        summary.totalBatches.toLocaleString('id-ID'),
        summary.byStatus.handed_over.toLocaleString('id-ID'),
        summary.byStatus.ready_pickup.toLocaleString('id-ID'),
        (summary.byStatus.processing + summary.byStatus.packed).toLocaleString('id-ID'),
        (summary.byStatus.pending + summary.byStatus.hold + summary.byStatus.check + summary.byStatus.cancelled + summary.byStatus.returned).toLocaleString('id-ID'),
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 1.4,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
    didParseCell: (hookData: any) => {
      if (hookData.section === 'body' && hookData.row.index === summary.byMarketplace.length) {
        hookData.cell.styles.fillColor = [241, 245, 249];
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const detailStartY = ((doc as any).lastAutoTable?.finalY || 72) + 4;

  // 4. Main Detail Table (11 Columns = 273mm exact — SKU, Nama Produk, Size, Qty terpisah, ZERO Lokasi Picking)
  const detailRows: string[][] = [];
  const rowOrderIdxMap: number[] = [];

  summary.orders.forEach((ord, idx) => {
    const rawItems = getReportableItems(ord);
    const items: DailyCutoffReportItem[] =
      rawItems.length > 0
        ? rawItems
        : [{ sku: '-', nama_produk: '-', size: '', qty: 0, item_type: 'sale' }];
    const seqLine = typeof ord.daily_seq_no === 'number' ? `#${ord.daily_seq_no}` : '-';
    const batchLine = ord.batch_id ? `${seqLine}\n${ord.batch_id}` : seqLine;
    const courierLine = ord.courier_name || COURIER_GROUP_LABELS[ord.courier_group] || '-';
    const resiLine = ord.tracking_no ? `${courierLine}\n${ord.tracking_no}` : courierLine;
    const recipientLine = [ord.recipient_name || ord.buyer_username || '-', ord.city || '']
      .filter(Boolean)
      .join('\n');
    const channelLabel = getDisplayChannelLabel(ord);
    const statusLabel = formatWmsStatusLabel(ord.wms_status);

    items.forEach((it, itemIdx) => {
      detailRows.push([
        itemIdx === 0 ? String(idx + 1) : '',
        itemIdx === 0 ? channelLabel : '',
        itemIdx === 0 ? batchLine : '',
        itemIdx === 0 ? String(ord.order_no || '-') : '',
        itemIdx === 0 ? resiLine : '',
        itemIdx === 0 ? recipientLine : '',
        String(it.sku || '-'),
        String(it.nama_produk || '-'),
        formatProductDisplaySize(it.size),
        String(it.item_type === 'packaging' ? 0 : it.qty),
        itemIdx === 0 ? statusLabel : '',
      ]);
      rowOrderIdxMap.push(idx);
    });
  });

  autoTable(doc, {
    startY: detailStartY,
    margin: { left: marginX, right: marginX, bottom: 14 },
    theme: 'grid',
    head: [[
      'No',
      'Kanal',
      'Urut / Batch',
      'No. Pesanan',
      'Ekspedisi & Resi',
      'Penerima',
      'SKU',
      'Nama Produk',
      'Size',
      'Qty',
      'Status',
    ]],
    body: [
      ...detailRows,
      [
        {
          content: `GRAND TOTAL: ${summary.totalOrders.toLocaleString('id-ID')} PESANAN · ${summary.totalBatches} BATCH`,
          colSpan: 9,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] },
        },
        {
          content: summary.totalProductQty.toLocaleString('id-ID'),
          styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] },
        },
        {
          content: `${summary.totalProductQty.toLocaleString('id-ID')} pcs`,
          styles: { halign: 'center', fontStyle: 'bold', fillColor: [241, 245, 249] },
        },
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 6.8,
      cellPadding: 1.4,
      valign: 'top',
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
      valign: 'middle',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 17, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 29, halign: 'left' },
      3: { cellWidth: 29, halign: 'left' },
      4: { cellWidth: 31, halign: 'left' },
      5: { cellWidth: 24, halign: 'left' },
      6: { cellWidth: 27, halign: 'left', font: 'courier', fontStyle: 'bold', fontSize: 6.5 },
      7: { cellWidth: 59, halign: 'left' },
      8: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
      9: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
      10: { cellWidth: 25, halign: 'center' },
    },
    didParseCell: (hookData: any) => {
      if (hookData.section === 'body' && hookData.row.index < rowOrderIdxMap.length) {
        const orderIdx = rowOrderIdxMap[hookData.row.index];
        if (orderIdx % 2 === 1) {
          hookData.cell.styles.fillColor = [248, 250, 252];
        }
      }
    },
  });

  // 5. Signature block on final page
  let finalY = ((doc as any).lastAutoTable?.finalY || 120) + 8;
  if (finalY + 28 > pageHeight - 12) {
    doc.addPage();
    finalY = 20;
  }

  const sigCols = [
    { x: marginX + 20, title: 'Disiapkan Oleh,', name: preparedBy },
    { x: pageWidth / 2, title: 'Diperiksa Oleh,', name: 'PIC Gudang' },
    { x: pageWidth - marginX - 20, title: 'Diketahui Oleh,', name: 'Manager Operasional' },
  ];
  sigCols.forEach((s) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(s.title, s.x, finalY, { align: 'center' });

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.line(s.x - 24, finalY + 17, s.x + 24, finalY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`( ${s.name} )`, s.x, finalY + 21.5, { align: 'center' });
  });

  // 6. Page Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `WMS Chocochips · Laporan Cut-Off Harian (${dateLabel}) · Tanpa Lokasi Picking`,
      marginX,
      pageHeight - 6
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, pageHeight - 6, {
      align: 'right',
    });
  }

  const filename = buildExportFilename(summary.reportDate, summary.selectedMarketplaces, 'pdf');
  doc.save(filename);
  return filename;
}
