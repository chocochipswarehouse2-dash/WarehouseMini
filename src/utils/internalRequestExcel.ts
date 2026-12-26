import * as XLSX from 'xlsx';
import { ProductItem } from '../types';
import { buildProductLookupMap, lookupProductBySku } from './productLookup';
import {
  InternalRequestCourierType,
  InternalRequestItem,
  InternalRequestRecipientInput,
} from '../services/internalRequestService';

export interface InternalRequestExcelParseResult {
  recipients: InternalRequestRecipientInput[];
  errors: string[];
  warnings: string[];
  totalRows: number;
  totalCatalogPcs: number;
  totalNonCatalogPcs: number;
  invalidSkuRows: Array<{ rowNo: number; recipient: string; sku: string; reason: string }>;
}

const EXCEL_TEMPLATE_HEADERS = [
  'No Urut Penerima',
  'Nama Penerima',
  'Username Sosmed / KOL',
  'No HP',
  'Alamat Lengkap',
  'Kota / Kecamatan',
  'Link Google Maps',
  'Jasa Kirim',
  'SKU',
  'Nama Item (Khusus Non-Jualan)',
  'Qty',
  'Satuan',
  'Catatan Paket / Kartu Ucapan',
  'Kemungkinan Kembali (Ya/Tidak)',
];

export function downloadInternalRequestExcelTemplate(): void {
  const sampleRows = [
    {
      'No Urut Penerima': 1,
      'Nama Penerima': 'Contoh KOL A',
      'Username Sosmed / KOL': '@contohkola',
      'No HP': '081234567890',
      'Alamat Lengkap': 'Jl. Sudirman No. 10, Jakarta Selatan',
      'Kota / Kecamatan': 'Jakarta Selatan',
      'Link Google Maps': 'https://maps.google.com/?q=-6.2088,106.8456',
      'Jasa Kirim': 'JNE',
      SKU: 'ISI-SKU-MASTER-DISINI',
      'Nama Item (Khusus Non-Jualan)': '',
      Qty: 1,
      Satuan: 'pcs',
      'Catatan Paket / Kartu Ucapan': 'Kartu ucapan: Happy Raya!',
      'Kemungkinan Kembali (Ya/Tidak)': 'Tidak',
    },
    {
      'No Urut Penerima': 1,
      'Nama Penerima': 'Contoh KOL A',
      'Username Sosmed / KOL': '@contohkola',
      'No HP': '081234567890',
      'Alamat Lengkap': 'Jl. Sudirman No. 10, Jakarta Selatan',
      'Kota / Kecamatan': 'Jakarta Selatan',
      'Link Google Maps': 'https://maps.google.com/?q=-6.2088,106.8456',
      'Jasa Kirim': 'JNE',
      SKU: '',
      'Nama Item (Khusus Non-Jualan)': 'Box Hardcover Hamper Pita Emas',
      Qty: 1,
      Satuan: 'box',
      'Catatan Paket / Kartu Ucapan': '',
      'Kemungkinan Kembali (Ya/Tidak)': 'Tidak',
    },
    {
      'No Urut Penerima': 2,
      'Nama Penerima': 'Contoh KOL B',
      'Username Sosmed / KOL': '@contohkolb',
      'No HP': '081298765432',
      'Alamat Lengkap': 'Jl. Kemang Raya No. 5, Jakarta Selatan',
      'Kota / Kecamatan': 'Kemang, Jakarta Selatan',
      'Link Google Maps': '',
      'Jasa Kirim': 'Kurir Internal',
      SKU: '',
      'Nama Item (Khusus Non-Jualan)': 'PR Card + Sticker Set Event',
      Qty: 1,
      Satuan: 'set',
      'Catatan Paket / Kartu Ucapan': 'Kirim sebelum jam 15:00',
      'Kemungkinan Kembali (Ya/Tidak)': 'Ya',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows, { header: EXCEL_TEMPLATE_HEADERS });
  ws['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 22 },
    { wch: 16 },
    { wch: 36 },
    { wch: 20 },
    { wch: 30 },
    { wch: 16 },
    { wch: 22 },
    { wch: 30 },
    { wch: 8 },
    { wch: 10 },
    { wch: 28 },
    { wch: 26 },
  ];

  const guideRows = [
    { Panduan: '1. Aturan Pengelompokan Penerima', Keterangan: '1 baris = 1 item produk. Baris dengan No Urut Penerima (atau Nama + No HP) sama akan digabung menjadi 1 paket penerima.' },
    { Panduan: '2. Produk Jualan vs Non-Jualan', Keterangan: 'Jika kolom SKU diisi, wajib sesuai Master Produk DealPOS. Jika kolom SKU dikosongkan, item otomatis dianggap Non-Jualan (freegift/hamper/produk luar) tanpa stok.' },
    { Panduan: '3. Jasa Kirim yang Didukung', Keterangan: 'JNE, Lion Parcel, J&T, SiCepat, AnterAja, Instan Gojek/Grab, Kurir Internal, Ambil Sendiri.' },
    { Panduan: '4. Hapus Baris Contoh', Keterangan: 'Hapus atau timpa 3 baris contoh sebelum mengunggah file ke tab Internal Request.' },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 34 }, { wch: 90 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template Permintaan');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan Pengisian');
  XLSX.writeFile(wb, 'Template_Internal_Request_WMS.xlsx');
}

function normalizeCourierType(courierNameRaw: string): {
  courier_type: InternalRequestCourierType;
  courier_name: string;
} {
  const clean = String(courierNameRaw || '').trim();
  const upper = clean.toUpperCase();
  if (!clean) return { courier_type: 'expedition', courier_name: 'JNE' };
  if (upper.includes('INTERNAL') || upper.includes('DRIVER') || upper.includes('KURIR TOKO')) {
    return { courier_type: 'internal_courier', courier_name: 'Kurir Internal' };
  }
  if (
    upper.includes('INSTAN') ||
    upper.includes('GOJEK') ||
    upper.includes('GOSEND') ||
    upper.includes('GRAB') ||
    upper.includes('LALAMOVE') ||
    upper.includes('SAMEDAY') ||
    upper.includes('SAME DAY')
  ) {
    return { courier_type: 'instant_3pl', courier_name: clean };
  }
  if (upper.includes('AMBIL') || upper.includes('SELF') || upper.includes('PICKUP SENDIRI')) {
    return { courier_type: 'self_pickup', courier_name: 'Ambil Sendiri' };
  }
  return { courier_type: 'expedition', courier_name: clean };
}

function getCell(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const cLow = cand.toLowerCase().trim();
    const matchedKey = keys.find((k) => k.toLowerCase().trim() === cLow);
    if (matchedKey !== undefined && row[matchedKey] !== null && row[matchedKey] !== undefined) {
      return String(row[matchedKey]).trim();
    }
  }
  for (const cand of candidates) {
    const cLow = cand.toLowerCase().trim();
    const matchedKey = keys.find((k) => k.toLowerCase().includes(cLow));
    if (matchedKey !== undefined && row[matchedKey] !== null && row[matchedKey] !== undefined) {
      return String(row[matchedKey]).trim();
    }
  }
  return '';
}

function normalizePhone(raw: string): string {
  const cleaned = String(raw || '').replace(/[^\d+]/g, '');
  if (cleaned.startsWith('62')) return `0${cleaned.slice(2)}`;
  if (cleaned.startsWith('+62')) return `0${cleaned.slice(3)}`;
  if (cleaned.length >= 8 && cleaned.startsWith('8')) return `0${cleaned}`;
  return cleaned || String(raw || '').trim();
}

export async function parseInternalRequestExcelFile(
  file: File,
  productCatalog: ProductItem[]
): Promise<InternalRequestExcelParseResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    return {
      recipients: [],
      errors: ['File Excel tidak memiliki lembar kerja (sheet).'],
      warnings: [],
      totalRows: 0,
      totalCatalogPcs: 0,
      totalNonCatalogPcs: 0,
      invalidSkuRows: [],
    };
  }

  const ws = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return {
      recipients: [],
      errors: ['Tidak ada baris data yang ditemukan pada file Excel.'],
      warnings: [],
      totalRows: 0,
      totalCatalogPcs: 0,
      totalNonCatalogPcs: 0,
      invalidSkuRows: [],
    };
  }

  const lookupMap = buildProductLookupMap(productCatalog);
  const errors: string[] = [];
  const warnings: string[] = [];
  const invalidSkuRows: Array<{ rowNo: number; recipient: string; sku: string; reason: string }> = [];
  const recipientMap = new Map<string, InternalRequestRecipientInput>();

  let totalRows = 0;
  let totalCatalogPcs = 0;
  let totalNonCatalogPcs = 0;

  rawRows.forEach((row, idx) => {
    const rowNo = idx + 2;
    const recipientName = getCell(row, ['Nama Penerima', 'Penerima', 'Nama KOL', 'Nama']);
    const seqNo = getCell(row, ['No Urut Penerima', 'No Urut', 'Urut', 'Group']);
    const socialHandle = getCell(row, ['Username Sosmed / KOL', 'Username', 'Sosmed', 'Instagram', 'TikTok', 'KOL']);
    const phoneRaw = getCell(row, ['No HP', 'No Telp', 'No. HP', 'Telepon', 'HP', 'WhatsApp', 'WA']);
    const phone = normalizePhone(phoneRaw);
    const address = getCell(row, ['Alamat Lengkap', 'Alamat', 'Address']);
    const city = getCell(row, ['Kota / Kecamatan', 'Kota', 'Kecamatan', 'City']);
    const mapsUrl = getCell(row, ['Link Google Maps', 'Google Maps', 'Maps URL', 'Maps']);
    const courierRaw = getCell(row, ['Jasa Kirim', 'Ekspedisi', 'Kurir', 'Pengiriman']);
    const skuRaw = getCell(row, ['SKU', 'Kode SKU', 'Kode Produk']).toUpperCase();
    const nonCatName = getCell(row, ['Nama Item (Khusus Non-Jualan)', 'Nama Item', 'Nama Produk', 'Freegift', 'Item']);
    const qtyRaw = getCell(row, ['Qty', 'Jumlah', 'Quantity']);
    const unitRaw = getCell(row, ['Satuan', 'Unit']) || 'pcs';
    const notesRaw = getCell(row, ['Catatan Paket / Kartu Ucapan', 'Catatan Paket', 'Kartu Ucapan', 'Catatan', 'Notes']);
    const expectRetRaw = getCell(row, ['Kemungkinan Kembali (Ya/Tidak)', 'Kemungkinan Kembali', 'Kembali', 'Retur']);

    // Lewati baris kosong penuh
    if (!recipientName && !skuRaw && !nonCatName && !address) return;
    totalRows += 1;

    if (!recipientName) {
      errors.push(`Baris ${rowNo}: Nama Penerima wajib diisi.`);
      return;
    }

    const parsedQty = Math.max(0, Math.floor(Number(String(qtyRaw || '1').replace(/[^\d.]/g, '')) || 0));
    if (parsedQty <= 0) {
      errors.push(`Baris ${rowNo} (${recipientName}): Qty harus angka lebih dari 0.`);
      return;
    }

    if (!phone) {
      warnings.push(`Baris ${rowNo} (${recipientName}): No HP masih kosong.`);
    }
    if (!address) {
      warnings.push(`Baris ${rowNo} (${recipientName}): Alamat lengkap masih kosong.`);
    }

    const groupKey = seqNo
      ? `SEQ:${seqNo.toLowerCase()}::${recipientName.toLowerCase()}`
      : `REC:${recipientName.toLowerCase().trim()}::${phone.toLowerCase().trim()}`;

    const courier = normalizeCourierType(courierRaw);
    const expectReturn = ['ya', 'yes', 'true', '1', 'y'].includes(expectRetRaw.toLowerCase());

    let item: InternalRequestItem | null = null;
    if (skuRaw) {
      const master = lookupProductBySku(skuRaw, lookupMap);
      if (!master || !master.found) {
        invalidSkuRows.push({
          rowNo,
          recipient: recipientName,
          sku: skuRaw,
          reason: 'SKU tidak ditemukan di Master Produk.',
        });
        errors.push(`Baris ${rowNo} (${recipientName}): SKU "${skuRaw}" tidak ada di Master Produk.`);
      } else {
        item = {
          id: `itm-${Date.now()}-${rowNo}-${Math.random().toString(36).slice(2, 6)}`,
          item_type: 'catalog',
          sku: String(master.sku || skuRaw).trim().toUpperCase(),
          nama_produk: String(master.nama_produk || nonCatName || skuRaw).trim(),
          size: String(master.size || '-').trim(),
          qty: parsedQty,
          unit: unitRaw || 'pcs',
          item_status: 'ready',
        };
        totalCatalogPcs += parsedQty;
      }
    } else if (nonCatName) {
      item = {
        id: `itm-${Date.now()}-${rowNo}-${Math.random().toString(36).slice(2, 6)}`,
        item_type: 'non_catalog',
        sku: 'NON-CATALOG',
        nama_produk: nonCatName,
        size: '-',
        qty: parsedQty,
        unit: unitRaw || 'pcs',
        item_status: 'ready',
      };
      totalNonCatalogPcs += parsedQty;
    } else {
      errors.push(`Baris ${rowNo} (${recipientName}): Isi kolom SKU (produk jualan) atau Nama Item (non-jualan).`);
      return;
    }

    if (!item) return;

    const existing = recipientMap.get(groupKey);
    if (existing) {
      existing.items.push(item);
      if (!existing.recipient_phone && phone) existing.recipient_phone = phone;
      if (!existing.recipient_address && address) existing.recipient_address = address;
      if (!existing.recipient_city && city) existing.recipient_city = city;
      if (!existing.maps_url && mapsUrl) existing.maps_url = mapsUrl;
      if (!existing.social_handle && socialHandle) existing.social_handle = socialHandle;
      if (notesRaw && !existing.package_notes?.includes(notesRaw)) {
        existing.package_notes = existing.package_notes
          ? `${existing.package_notes}; ${notesRaw}`
          : notesRaw;
      }
      if (expectReturn) existing.expect_return = true;
    } else {
      recipientMap.set(groupKey, {
        recipient_name: recipientName,
        social_handle: socialHandle,
        recipient_phone: phone,
        recipient_address: address,
        recipient_city: city,
        maps_url: mapsUrl,
        courier_type: courier.courier_type,
        courier_name: courier.courier_name,
        package_notes: notesRaw,
        expect_return: expectReturn,
        items: [item],
      });
    }
  });

  return {
    recipients: Array.from(recipientMap.values()),
    errors,
    warnings,
    totalRows,
    totalCatalogPcs,
    totalNonCatalogPcs,
    invalidSkuRows,
  };
}
