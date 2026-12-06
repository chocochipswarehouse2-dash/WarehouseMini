import { SatuanMutasiStore } from '../types';
import {
  STORE_CODE_TO_FULL_NAME,
  isBazaarStoreName,
  getFullStoreName,
} from './gasManualShipment';
import { compressImage } from '../utils/imageCompressor';

export interface StoreOptionLite {
  id?: string;
  nama: string;
  kode?: string;
  fulfillment?: string;
}

export interface ParsedDocumentLineItem {
  nama_barang: string;
  qty: number;
  keterangan?: string;
}

export interface ParsedPenerimaanDocument {
  asal_store_nama: string;
  asal_store_id: string;
  asal_raw: string;
  asal_matched: boolean;
  no_surat_jalan: string;
  kategori_produk: string;
  up_tujuan: string;
  up_tujuan_raw: string;
  up_tujuan_matched: boolean;
  tanggal_dokumen: string;
  deskripsi: string;
  qty: number;
  satuan_qty: SatuanMutasiStore;
  keterangan: string;
  pengirim_pic: string;
  items: ParsedDocumentLineItem[];
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
  modelUsed?: string;
}

export interface PreparedScanPhoto {
  dataUrl: string;
  mimeType: string;
  base64: string;
  width: number;
  height: number;
}

const WAREHOUSE_DESTINATION_TOKENS = new Set([
  'WH',
  'WAREHOUSE',
  'GUDANG',
  'PUSAT',
  'HO',
  'HEADOFFICE',
  'OFFICE',
  'KANTOR',
  'CHOCOCHIPSWH',
  'WHCHOCOCHIPS',
  'GUDANGPUSAT',
  'GUDANGUTAMA',
  'ONLINE',
  'MARKETPLACE',
]);

const GA_DESTINATION_TOKENS = new Set(['GA', 'GENERALAFFAIR', 'UMUM']);
const FINANCE_DESTINATION_TOKENS = new Set([
  'FINANCE',
  'ACCOUNTING',
  'ACC',
  'FIN',
  'KEUANGAN',
  'FINANCEACCOUNTING',
]);

/**
 * Alias tambahan tulisan tangan di form kertas agar kode yang mirip hurufnya
 * tetap akurat mengarah ke store resmi tanpa pernah tertukar Store Reguler vs Bazaar.
 */
const HANDWRITTEN_STORE_CODE_ALIASES: Record<string, string> = {
  LWT: 'Living World Tangerang',
  LWS: 'Living World Tangerang',
  LUT: 'Living World Tangerang', // tulisan tangan W sering terbaca U pada LWT
  BLWS: 'Bazaar Living World Tangerang',
  BLWT: 'Bazaar Living World Tangerang',
  MKG: 'Mall Kelapa Gading',
  DPM: 'Deli Park Medan',
  DP: 'Deli Park Medan',
  GST: 'Gading Serpong Tangerang',
  EST: 'Gading Serpong Tangerang', // tulisan tangan G sering terbaca E pada Gst
  CPJ: 'Central Park Jakarta',
  CP: 'Central Park Jakarta',
  CWS: 'Ciputra World Surabaya',
  CW: 'Ciputra World Surabaya',
  PIM: 'Pondok Indah Mall',
  LMP: 'Lippo Mall Puri',
  LP: 'Lippo Mall Puri',
  LVT: 'La Vela Tangerang',
  LVL: 'La Vela Tangerang',
  NSJ: 'Neo Soho Jakarta',
  NS: 'Neo Soho Jakarta',
  PHB: 'Paskal Hyper Square Bandung',
  PASKAL: 'Paskal Hyper Square Bandung',
  PMS: 'Pakuwon Mall Surabaya',
  BPMS: 'Bazaar Pakuwon Mall Surabaya',
  SPM: 'Sun Plaza Medan',
  TP: 'Tunjungan Plaza Surabaya',
  TPS: 'Tunjungan Plaza Surabaya',
  GAIA: 'Gaia Pontianak',
  BTS: 'By The Sea PIK',
  PIK: 'By The Sea PIK',
  KYTE: 'Kyte',
  SMS: 'Bazaar Summarecon Mall Serpong',
  EPM: 'Bazaar Emporium Pluit Mall',
  BEMP: 'Bazaar Emporium Pluit Mall',
};

function normalizeToken(val?: string | null): string {
  return String(val || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Cocokkan kode/nama store hasil bacaan foto ke master daftar store WMS.
 * Menjaga isolasi ketat antara Store reguler vs outlet Bazaar.
 */
export function resolveStoreFromScanText(
  rawText: string,
  stores: StoreOptionLite[]
): { nama: string; id: string; matched: boolean } {
  const clean = String(rawText || '').trim();
  if (!clean) return { nama: '', id: '', matched: false };

  const compact = normalizeToken(clean);
  if (!compact || WAREHOUSE_DESTINATION_TOKENS.has(compact)) {
    return { nama: '', id: '', matched: false };
  }

  const rawIsBazaar = isBazaarStoreName(clean);

  // 1. Cek kode resmi / alias tulisan tangan
  const mappedCanonical =
    STORE_CODE_TO_FULL_NAME[compact] ||
    HANDWRITTEN_STORE_CODE_ALIASES[compact] ||
    getFullStoreName(clean);
  const canonicalIsBazaar = isBazaarStoreName(mappedCanonical) || rawIsBazaar;

  // 2. Cocokkan ke daftar stores aktif (hormati isolasi Bazaar vs Store reguler)
  const poolSameType = stores.filter(
    (s) => isBazaarStoreName(s.nama) === canonicalIsBazaar
  );
  const searchPool = poolSameType.length > 0 ? poolSameType : stores;

  // 2a. Exact match nama atau kode
  for (const s of searchPool) {
    const sNamaNorm = normalizeToken(s.nama);
    const sKodeNorm = normalizeToken(s.kode);
    if (
      (sKodeNorm && sKodeNorm === compact) ||
      sNamaNorm === compact ||
      (mappedCanonical && sNamaNorm === normalizeToken(mappedCanonical))
    ) {
      return { nama: s.nama, id: s.id || '', matched: true };
    }
  }

  // 2b. Partial match (mis. "Kelapa Gading" -> "Mall Kelapa Gading")
  const targetNorm = normalizeToken(mappedCanonical || clean);
  if (targetNorm.length >= 3) {
    for (const s of searchPool) {
      const sNamaNorm = normalizeToken(s.nama);
      if (sNamaNorm.includes(targetNorm) || targetNorm.includes(sNamaNorm)) {
        return { nama: s.nama, id: s.id || '', matched: true };
      }
    }
  }

  // 3. Jika cocok kamus kode resmi tetapi belum ada di list outlet lokal
  if (STORE_CODE_TO_FULL_NAME[compact] || HANDWRITTEN_STORE_CODE_ALIASES[compact]) {
    const fullName = STORE_CODE_TO_FULL_NAME[compact] || HANDWRITTEN_STORE_CODE_ALIASES[compact];
    return { nama: fullName, id: '', matched: true };
  }

  return { nama: clean, id: '', matched: false };
}

/**
 * Siapkan gambar dokumen dengan resolusi cukup tajam (maks 1400px JPEG)
 * agar tulisan tangan di balik plastik tetap terbaca akurat sekaligus ringan diupload.
 */
export async function prepareDocumentPhotoForScan(
  fileOrDataUrl: File | Blob | string
): Promise<PreparedScanPhoto> {
  if (typeof fileOrDataUrl === 'string') {
    const trimmed = fileOrDataUrl.trim();
    const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      return {
        dataUrl: trimmed,
        mimeType: match[1],
        base64: match[2],
        width: 1280,
        height: 960,
      };
    }
    throw new Error('Format foto tidak valid.');
  }

  const compressed = await compressImage(fileOrDataUrl, 1400, 0.84);
  const match = compressed.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Gagal memproses foto dokumen.');
  }

  return {
    dataUrl: compressed.dataUrl,
    mimeType: match[1],
    base64: match[2],
    width: compressed.width,
    height: compressed.height,
  };
}

function buildStoreDirectoryPromptHint(stores: StoreOptionLite[]): string {
  const seen = new Set<string>();
  const lines: string[] = [];

  for (const [code, name] of Object.entries(STORE_CODE_TO_FULL_NAME)) {
    const key = `${code}|${name}`;
    if (!seen.has(key)) {
      seen.add(key);
      lines.push(`- ${code} = ${name}`);
    }
  }

  for (const s of stores) {
    const label = s.kode ? `- ${s.kode} = ${s.nama}` : `- ${s.nama}`;
    if (!seen.has(label)) {
      seen.add(label);
      lines.push(label);
    }
  }

  return lines.join('\n');
}

function normalizeKategoriAndTujuan(params: {
  rawKategori: string;
  rawCatatan: string;
  rawTo: string;
  rawFrom: string;
  stores: StoreOptionLite[];
  kategoriList: string[];
}): {
  kategori_produk: string;
  up_tujuan: string;
  up_tujuan_matched: boolean;
} {
  const { rawKategori, rawCatatan, rawTo, stores, kategoriList } = params;
  const combinedHint = `${rawKategori} ${rawCatatan}`.toLowerCase();
  const toCompact = normalizeToken(rawTo);
  const resolvedToStore = resolveStoreFromScanText(rawTo, stores);

  const pickExistingCategory = (preferred: string): string => {
    const exact = kategoriList.find((c) => c.toLowerCase() === preferred.toLowerCase());
    return exact || preferred;
  };

  // 1. Cek apakah tujuan adalah Store lain atau catatan menyebut mutasi antar store
  const isMutasiSignal =
    combinedHint.includes('mutasi') ||
    combinedHint.includes('transfer') ||
    combinedHint.includes('pindah');

  if (resolvedToStore.matched && (isMutasiSignal || !WAREHOUSE_DESTINATION_TOKENS.has(toCompact))) {
    return {
      kategori_produk: pickExistingCategory('Mutasi Antar Store'),
      up_tujuan: resolvedToStore.nama,
      up_tujuan_matched: true,
    };
  }

  // 2. Cek sinyal kategori lain dari catatan/form
  if (
    combinedHint.includes('reject') ||
    combinedHint.includes('defect') ||
    combinedHint.includes('rusak') ||
    combinedHint.includes('cacat') ||
    combinedHint.includes('retur')
  ) {
    return {
      kategori_produk: pickExistingCategory('Retur Reject'),
      up_tujuan: 'Warehouse',
      up_tujuan_matched: true,
    };
  }

  if (combinedHint.includes('tarikan') || /\bmd\b/.test(combinedHint) || combinedHint.includes('pull')) {
    return {
      kategori_produk: pickExistingCategory('Tarikan MD'),
      up_tujuan: 'Warehouse',
      up_tujuan_matched: true,
    };
  }

  if (combinedHint.includes('request') || /\breq\b/.test(combinedHint)) {
    return {
      kategori_produk: pickExistingCategory('Request'),
      up_tujuan: 'Warehouse',
      up_tujuan_matched: true,
    };
  }

  if (
    combinedHint.includes('complementary') ||
    combinedHint.includes('paperbag') ||
    combinedHint.includes('hanger') ||
    combinedHint.includes('plastik') ||
    GA_DESTINATION_TOKENS.has(toCompact)
  ) {
    return {
      kategori_produk: pickExistingCategory('Complementary'),
      up_tujuan: 'GA (General Affair)',
      up_tujuan_matched: true,
    };
  }

  if (
    combinedHint.includes('dokumen') ||
    combinedHint.includes('laporan') ||
    combinedHint.includes('kwitansi') ||
    combinedHint.includes('invoice') ||
    FINANCE_DESTINATION_TOKENS.has(toCompact)
  ) {
    return {
      kategori_produk: pickExistingCategory('Dokumen / Laporan'),
      up_tujuan: 'Finance/Accounting',
      up_tujuan_matched: true,
    };
  }

  if (isMutasiSignal) {
    return {
      kategori_produk: pickExistingCategory('Mutasi Antar Store'),
      up_tujuan: resolvedToStore.nama || rawTo.trim() || 'Store Tujuan',
      up_tujuan_matched: Boolean(resolvedToStore.nama),
    };
  }

  if (WAREHOUSE_DESTINATION_TOKENS.has(toCompact) || !rawTo.trim()) {
    return {
      kategori_produk: pickExistingCategory('Tarikan MD'),
      up_tujuan: 'Warehouse',
      up_tujuan_matched: Boolean(rawTo.trim()),
    };
  }

  // Default fallback jika ada teks tujuan khusus
  return {
    kategori_produk: pickExistingCategory('Lainnya (Manual)'),
    up_tujuan: rawTo.trim(),
    up_tujuan_matched: false,
  };
}

function formatLineItemsSummary(items: ParsedDocumentLineItem[]): string {
  const clean = items
    .map((it) => {
      const name = String(it.nama_barang || '').trim();
      const qty = Number(it.qty) || 0;
      const note = String(it.keterangan || '').trim();
      if (!name) return '';
      const qtyPart = qty > 0 ? ` (${qty})` : '';
      const notePart = note && !name.toLowerCase().includes(note.toLowerCase()) ? ` - ${note}` : '';
      return `${name}${qtyPart}${notePart}`;
    })
    .filter(Boolean);
  return clean.join(', ');
}

function safeParseAiJson(rawText: string): any {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fences if present
    const stripped = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    try {
      return JSON.parse(stripped);
    } catch {
      const start = stripped.indexOf('{');
      const end = stripped.lastIndexOf('}');
      if (start >= 0 && end > start) {
        return JSON.parse(stripped.slice(start, end + 1));
      }
      return null;
    }
  }
}

/**
 * Kirim 1 foto dokumen lampiran penerimaan barang ke server-side `/api/ai`
 * (Gemini 4 Hydrogen dengan failover otomatis ke Gemini 3.1 Flash Lite)
 * untuk mengekstrak data terstruktur siap cocokin operator.
 */
export async function parsePenerimaanDocumentPhoto(
  preparedPhoto: PreparedScanPhoto,
  context: {
    stores: StoreOptionLite[];
    kategoriList: string[];
  }
): Promise<ParsedPenerimaanDocument> {
  const storeRefText = buildStoreDirectoryPromptHint(context.stores);
  const categoryRefText = context.kategoriList.join(', ');

  const systemInstruction = [
    'Anda adalah sistem pembaca dokumen operasional gudang Chocochips (FORM PENGIRIMAN BARANG maupun catatan tulisan tangan lampiran paket di dalam plastik).',
    'Tugas Anda membaca tulisan tangan dan teks cetak pada foto dokumen secara teliti lalu mengembalikan JSON terstruktur.',
    'Perhatikan baik-baik:',
    '1. Kode toko Chocochips yang sah (jangan salah baca tulisan tangan huruf mirip seperti LWT vs LUT, GST vs EST, MKG, DPM):',
    storeRefText,
    '2. Nomor dokumen / No. Dealpos biasanya berpola seperti 26.12.00015, 26.12.00016, 26.12.00009, SJ/..., atau kode di kanan atas (prioritaskan No. Dealpos, jika kosong pakai No. Nota).',
    '3. Cek kolom "From" (asal store), "To" (tujuan store/Warehouse/GA/Finance), "Catatan"/"Note" (mis. Mutasi, Tarikan MD, Retur Reject, Request, Complementary, Dokumen), "Tanggal", tabel "Nama Barang" + "Qty" + "Keterangan", baris "TOTAL", dan nama di "Hormat Kami" (jika ada).',
    '4. Jika di dalam satu baris ada rincian ukuran (mis. "Usagi Top Brown M2, L1" qty 3, atau "Tuscany pink M" qty 1, atau "Walda Maroon (S)" qty 1), tulis lengkap di nama_barang.',
    '5. Hitung total_qty secara akurat: gunakan angka baris TOTAL jika jelas terbaca dan cocok dengan jumlah qty tiap baris; jika baris TOTAL tidak ada, jumlahkan qty seluruh item.',
    `6. Pilih kategori_produk paling sesuai dari daftar: ${categoryRefText}. Jika From=Store dan To=Store lain atau catatan="Mutasi", pilih "Mutasi Antar Store".`,
    '7. Jangan mengarang data yang tidak terlihat di foto. Jika ada bagian buram/terpotong, kosongkan field terkait dan tulis peringatan singkat di array warnings.',
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      from_raw: {
        type: 'STRING',
        description: 'Kode atau nama pengirim/store pada baris From (mis. LWT, MKG, GST).',
      },
      to_raw: {
        type: 'STRING',
        description: 'Kode atau nama tujuan pada baris To (mis. MKG, DPM, Warehouse).',
      },
      no_surat_jalan: {
        type: 'STRING',
        description: 'Nomor Dealpos / No. Nota / kode dokumen utama (mis. 26.12.00015). Kosongkan jika tidak ada.',
      },
      tanggal_dokumen: {
        type: 'STRING',
        description: 'Tanggal yang tertulis di dokumen (mis. 04/12/2026). Kosongkan jika tidak ada.',
      },
      catatan_raw: {
        type: 'STRING',
        description: 'Teks pada kolom Catatan / Note (mis. Mutasi, Tarikan MD, Reject).',
      },
      kategori_produk: {
        type: 'STRING',
        description: 'Kategori produk paling sesuai (Mutasi Antar Store, Tarikan MD, Retur Reject, Request, Complementary, Dokumen / Laporan, Lainnya (Manual)).',
      },
      items: {
        type: 'ARRAY',
        description: 'Daftar baris barang yang tertulis pada dokumen.',
        items: {
          type: 'OBJECT',
          properties: {
            nama_barang: { type: 'STRING' },
            qty: { type: 'INTEGER' },
            keterangan: { type: 'STRING' },
          },
          required: ['nama_barang', 'qty'],
        },
      },
      total_qty: {
        type: 'INTEGER',
        description: 'Total jumlah qty barang keseluruhan pada dokumen.',
      },
      satuan_qty: {
        type: 'STRING',
        description: 'Salah satu dari: Pcs, Koli, Pax. Default Pcs jika berupa item baju/produk satuan.',
      },
      pengirim_pic: {
        type: 'STRING',
        description: 'Nama penanda tangan di bagian Hormat Kami jika tertulis.',
      },
      confidence: {
        type: 'STRING',
        description: 'Tingkat kejelasan pembacaan foto: high, medium, atau low.',
      },
      warnings: {
        type: 'ARRAY',
        items: { type: 'STRING' },
        description: 'Catatan singkat jika ada angka/tulisan yang kurang jelas atau perlu dicek manual.',
      },
    },
    required: ['from_raw', 'to_raw', 'no_surat_jalan', 'kategori_produk', 'total_qty', 'satuan_qty', 'confidence'],
  };

  const response = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestedModel: 'gemini-4-hydrogen',
      speedMode: 'auto',
      analysisHint: 'analytical',
      stream: false,
      systemInstruction,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema,
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: preparedPhoto.mimeType,
                data: preparedPhoto.base64,
              },
            },
            {
              text: 'Baca seluruh isi dokumen lampiran pengiriman/mutasi barang pada foto ini dan keluarkan hasilnya dalam JSON sesuai skema.',
            },
          ],
        },
      ],
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Gagal membaca dokumen (HTTP ${response.status})`);
  }

  const parsed = safeParseAiJson(data?.text || '');
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Hasil pembacaan foto tidak dapat dikenali. Silakan isi manual atau foto ulang lebih jelas.');
  }

  const fromRaw = String(parsed.from_raw || '').trim();
  const toRaw = String(parsed.to_raw || '').trim();
  const noSj = String(parsed.no_surat_jalan || '').trim();
  const tglDok = String(parsed.tanggal_dokumen || '').trim();
  const catatanRaw = String(parsed.catatan_raw || '').trim();
  const pengirimPic = String(parsed.pengirim_pic || '').trim();

  const items: ParsedDocumentLineItem[] = Array.isArray(parsed.items)
    ? parsed.items
        .map((it: any) => ({
          nama_barang: String(it?.nama_barang || '').trim(),
          qty: Math.max(0, Math.round(Number(it?.qty) || 0)),
          keterangan: String(it?.keterangan || '').trim(),
        }))
        .filter((it: ParsedDocumentLineItem) => it.nama_barang || it.qty > 0)
    : [];

  const sumItemsQty = items.reduce((sum, it) => sum + (it.qty || 0), 0);
  const rawTotalQty = Math.round(Number(parsed.total_qty) || 0);
  const finalQty = rawTotalQty > 0 ? rawTotalQty : sumItemsQty > 0 ? sumItemsQty : 1;

  const rawSatuan = String(parsed.satuan_qty || 'Pcs').trim().toLowerCase();
  const satuanQty: SatuanMutasiStore =
    rawSatuan === 'koli' ? 'Koli' : rawSatuan === 'pax' ? 'Pax' : 'Pcs';

  const resolvedFrom = resolveStoreFromScanText(fromRaw, context.stores);
  const resolvedKatTujuan = normalizeKategoriAndTujuan({
    rawKategori: String(parsed.kategori_produk || ''),
    rawCatatan: catatanRaw,
    rawTo: toRaw,
    rawFrom: fromRaw,
    stores: context.stores,
    kategoriList: context.kategoriList,
  });

  const deskripsi = formatLineItemsSummary(items) || catatanRaw || '';

  const ketParts: string[] = [];
  if (tglDok) ketParts.push(`Tgl Dok: ${tglDok}`);
  if (pengirimPic) ketParts.push(`Pengirim: ${pengirimPic}`);
  if (catatanRaw && !deskripsi.toLowerCase().includes(catatanRaw.toLowerCase())) {
    ketParts.push(`Catatan: ${catatanRaw}`);
  }

  const warnings: string[] = Array.isArray(parsed.warnings)
    ? parsed.warnings.map((w: any) => String(w || '').trim()).filter(Boolean)
    : [];

  if (rawTotalQty > 0 && sumItemsQty > 0 && rawTotalQty !== sumItemsQty) {
    warnings.push(`Total tertulis (${rawTotalQty}) berbeda dari jumlah baris item (${sumItemsQty}) — mohon cocokkan.`);
  }
  if (!resolvedFrom.matched) {
    warnings.push(
      fromRaw
        ? `Asal Store "${fromRaw}" belum cocok otomatis — pilih dari daftar Store.`
        : 'Asal Store tidak terbaca — mohon pilih manual.'
    );
  }
  if (!noSj) {
    warnings.push('No. Dealpos / Surat Jalan tidak terbaca di foto.');
  }

  const confidenceRaw = String(parsed.confidence || 'medium').toLowerCase();
  const confidence: 'high' | 'medium' | 'low' =
    confidenceRaw === 'high' && warnings.length === 0
      ? 'high'
      : confidenceRaw === 'low' || !resolvedFrom.matched
      ? 'low'
      : 'medium';

  return {
    asal_store_nama: resolvedFrom.nama,
    asal_store_id: resolvedFrom.id,
    asal_raw: fromRaw,
    asal_matched: resolvedFrom.matched,
    no_surat_jalan: noSj,
    kategori_produk: resolvedKatTujuan.kategori_produk,
    up_tujuan: resolvedKatTujuan.up_tujuan,
    up_tujuan_raw: toRaw,
    up_tujuan_matched: resolvedKatTujuan.up_tujuan_matched,
    tanggal_dokumen: tglDok,
    deskripsi,
    qty: finalQty,
    satuan_qty: satuanQty,
    keterangan: ketParts.join(' • '),
    pengirim_pic: pengirimPic,
    items,
    confidence,
    warnings,
    modelUsed: data?.model || 'gemini-4-hydrogen',
  };
}
