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
  recipientsWithoutItems: number;
  duplicatePhones: Array<{ phone: string; names: string[] }>;
  invalidSkuRows: Array<{ rowNo: number; recipient: string; sku: string; reason: string }>;
}

const EXCEL_TEMPLATE_HEADERS = [
  'Nama Penerima',
  'Username Sosmed / KOL',
  'No HP',
  'Alamat Lengkap',
  'Kota / Kecamatan',
  'Link Google Maps',
  'Jasa Kirim',
  'Nama Pengirim (Opsional)',
  'Catatan Paket / Kartu Ucapan',
  'Item Non-Jualan / Freegift (Opsional)',
  'Qty Non-Jualan',
  'Satuan',
];

export function downloadInternalRequestExcelTemplate(): void {
  const sampleRows = [
    {
      'Nama Penerima': 'Contoh KOL A',
      'Username Sosmed / KOL': '@contohkola',
      'No HP': '081234567890',
      'Alamat Lengkap': 'Jl. Sudirman No. 10, Jakarta Selatan',
      'Kota / Kecamatan': 'Jakarta Selatan',
      'Link Google Maps': 'https://maps.google.com/?q=-6.2088,106.8456',
      'Jasa Kirim': 'JNE',
      'Nama Pengirim (Opsional)': 'Chocochips PR Team',
      'Catatan Paket / Kartu Ucapan': 'Kartu ucapan: Happy Raya!',
      'Item Non-Jualan / Freegift (Opsional)': '',
      'Qty Non-Jualan': '',
      Satuan: '',
    },
    {
      'Nama Penerima': 'Contoh KOL B',
      'Username Sosmed / KOL': '@contohkolb',
      'No HP': '081298765432',
      'Alamat Lengkap': 'Jl. Kemang Raya No. 5, Jakarta Selatan',
      'Kota / Kecamatan': 'Kemang, Jakarta Selatan',
      'Link Google Maps': '',
      'Jasa Kirim': 'Kurir Internal',
      'Nama Pengirim (Opsional)': '',
      'Catatan Paket / Kartu Ucapan': 'Kirim sebelum jam 15:00',
      'Item Non-Jualan / Freegift (Opsional)': 'Box Hardcover Hamper Pita Emas',
      'Qty Non-Jualan': 1,
      Satuan: 'box',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows, { header: EXCEL_TEMPLATE_HEADERS });
  ws['!cols'] = [
    { wch: 20 },
    { wch: 22 },
    { wch: 16 },
    { wch: 36 },
    { wch: 20 },
    { wch: 30 },
    { wch: 18 },
    { wch: 24 },
    { wch: 30 },
    { wch: 32 },
    { wch: 15 },
    { wch: 10 },
  ];

  const guideRows = [
    {
      Panduan: '1. Tanpa Perlu Hafal SKU',
      Keterangan: 'Cukup isi data penerima & alamat. Produk jualan dapat dipilih langsung lewat pencarian nama produk di dalam Draft WMS setelah file diunggah.',
    },
    {
      Panduan: '2. Item Non-Jualan / Freegift',
      Keterangan: 'Jika ada freegift/box hamper/produk luar, cukup ketik bebas di kolom "Item Non-Jualan / Freegift (Opsional)" beserta qty dan satuannya.',
    },
    {
      Panduan: '3. Banyak Item Non-Jualan per Penerima',
      Keterangan: 'Bila 1 penerima punya beberapa item non-jualan, tulis beberapa baris dengan Nama Penerima & No HP yang sama — sistem otomatis menggabungkannya menjadi 1 paket.',
    },
    {
      Panduan: '4. Jasa Kirim',
      Keterangan: 'JNE, Lion Parcel, J&T, SiCepat, AnterAja, Instan Gojek/Grab, Kurir Internal, Ambil Sendiri, atau nama jasa kirim lain secara bebas.',
    },
    {
      Panduan: '5. Tersimpan sebagai Draft',
      Keterangan: 'Data hasil impor otomatis disimpan sebagai Draft (belum masuk antrean Warehouse) sampai Anda melengkapi produk & menekan "Kirim ke Warehouse".',
    },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 34 }, { wch: 92 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Penerima');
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
      recipientsWithoutItems: 0,
      duplicatePhones: [],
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
      recipientsWithoutItems: 0,
      duplicatePhones: [],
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
    const senderName = getCell(row, ['Nama Pengirim (Opsional)', 'Nama Pengirim', 'Pengirim']);
    const notesRaw = getCell(row, ['Catatan Paket / Kartu Ucapan', 'Catatan Paket', 'Kartu Ucapan', 'Catatan', 'Notes']);
    const skuRaw = getCell(row, ['SKU', 'Kode SKU', 'Kode Produk']).toUpperCase();
    const nonCatName = getCell(row, [
      'Item Non-Jualan / Freegift (Opsional)',
      'Item Non-Jualan',
      'Nama Item (Khusus Non-Jualan)',
      'Nama Item',
      'Freegift',
      'Hamper',
    ]);
    const qtyRaw = getCell(row, ['Qty Non-Jualan', 'Qty', 'Jumlah', 'Quantity']);
    const unitRaw = getCell(row, ['Satuan', 'Unit']) || 'pcs';

    if (!recipientName && !skuRaw && !nonCatName && !address) return;
    totalRows += 1;

    if (!recipientName) {
      errors.push(`Baris ${rowNo}: Nama Penerima wajib diisi.`);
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
    const parsedQty = Math.max(1, Math.floor(Number(String(qtyRaw || '1').replace(/[^\d.]/g, '')) || 1));

    const newItems: InternalRequestItem[] = [];

    // SKU opsional (jika user menyertakan kolom SKU di file mereka, tidak memblokir impor Draft bila tidak ditemukan)
    if (skuRaw) {
      const master = lookupProductBySku(skuRaw, lookupMap);
      if (!master || !master.found) {
        invalidSkuRows.push({
          rowNo,
          recipient: recipientName,
          sku: skuRaw,
          reason: 'SKU tidak ditemukan di Master Produk (dapat dipilih ulang di Draft WMS).',
        });
        warnings.push(`Baris ${rowNo} (${recipientName}): SKU "${skuRaw}" tidak ditemukan — dilewati, silakan pilih di Draft WMS.`);
      } else {
        newItems.push({
          id: `itm-${Date.now()}-${rowNo}-${Math.random().toString(36).slice(2, 6)}`,
          item_type: 'catalog',
          sku: String(master.sku || skuRaw).trim().toUpperCase(),
          nama_produk: String(master.nama_produk || skuRaw).trim(),
          size: String(master.size || '-').trim(),
          qty: parsedQty,
          unit: unitRaw || 'pcs',
          item_status: 'ready',
        });
        totalCatalogPcs += parsedQty;
      }
    }

    if (nonCatName) {
      newItems.push({
        id: `itm-${Date.now()}-${rowNo}-nc-${Math.random().toString(36).slice(2, 6)}`,
        item_type: 'non_catalog',
        sku: 'NON-CATALOG',
        nama_produk: nonCatName,
        size: '-',
        qty: parsedQty,
        unit: unitRaw || 'pcs',
        item_status: 'ready',
      });
      totalNonCatalogPcs += parsedQty;
    }

    const existing = recipientMap.get(groupKey);
    if (existing) {
      existing.items.push(...newItems);
      if (!existing.recipient_phone && phone) existing.recipient_phone = phone;
      if (!existing.recipient_address && address) existing.recipient_address = address;
      if (!existing.recipient_city && city) existing.recipient_city = city;
      if (!existing.maps_url && mapsUrl) existing.maps_url = mapsUrl;
      if (!existing.social_handle && socialHandle) existing.social_handle = socialHandle;
      if (!existing.sender_name && senderName) existing.sender_name = senderName;
      if (notesRaw && !existing.package_notes?.includes(notesRaw)) {
        existing.package_notes = existing.package_notes
          ? `${existing.package_notes}; ${notesRaw}`
          : notesRaw;
      }
    } else {
      recipientMap.set(groupKey, {
        recipient_name: recipientName,
        social_handle: socialHandle,
        recipient_phone: phone,
        recipient_address: address,
        recipient_city: city,
        maps_url: mapsUrl,
        sender_name: senderName,
        courier_type: courier.courier_type,
        courier_name: courier.courier_name,
        package_notes: notesRaw,
        items: newItems,
      });
    }
  });

  const recipients = Array.from(recipientMap.values());
  const recipientsWithoutItems = recipients.filter((r) => r.items.length === 0).length;

  // Deteksi No. HP duplikat lintas penerima berbeda
  const phoneBuckets = new Map<string, string[]>();
  for (const r of recipients) {
    const cleanPhone = String(r.recipient_phone || '').replace(/[^\d]/g, '');
    if (cleanPhone.length < 8) continue;
    const names = phoneBuckets.get(cleanPhone) || [];
    names.push(r.recipient_name);
    phoneBuckets.set(cleanPhone, names);
  }
  const duplicatePhones: Array<{ phone: string; names: string[] }> = [];
  for (const [phone, names] of phoneBuckets.entries()) {
    if (names.length > 1) {
      duplicatePhones.push({ phone, names });
    }
  }

  return {
    recipients,
    errors,
    warnings,
    totalRows,
    totalCatalogPcs,
    totalNonCatalogPcs,
    recipientsWithoutItems,
    duplicatePhones,
    invalidSkuRows,
  };
}
