import * as XLSX from 'xlsx';
import { KargoBillingRecord, KargoVendor } from './kargoRekapService';

export interface KargoParseResult {
  success: boolean;
  records: Array<Partial<KargoBillingRecord>>;
  detectedVendor: KargoVendor;
  rotationDeg?: 0 | 90 | 180 | 270;
  engine: 'gemini-vision' | 'xlsx' | 'csv';
  error?: string;
}

const KNOWN_STORE_PATTERNS: Array<{ code: string; regex: RegExp }> = [
  { code: 'CWS', regex: /\b(CWS|CIPUTRA\s*WORLD|SBY\s*CW)\b/i },
  { code: 'PMS', regex: /\b(PMS|PAKUWON\s*MALL\s*SURABAYA|PAKUWON\s*SBY)\b/i },
  { code: 'DPM', regex: /\b(DPM|DELI\s*PARK|DELIPARK)\b/i },
  { code: 'SPM', regex: /\b(SPM|SUN\s*PLAZA|SUNPLAZA)\b/i },
  { code: 'PHB', regex: /\b(PHB|PARIS\s*VAN\s*JAVA|PAKUWON\s*BANDUNG|BANDUNG|BDG)\b/i },
  { code: 'GAIA', regex: /\b(GAIA|PONTIANAK)\b/i },
  { code: 'MKG', regex: /\b(MKG|KELAPA\s*GADING)\b/i },
  { code: 'CPJ', regex: /\b(CPJ|CENTRAL\s*PARK)\b/i },
  { code: 'BTS', regex: /\b(BTS|BINTARO)\b/i },
  { code: 'HO/WH', regex: /\b(HEAD\s*OFFICE|SEDAYU\s*SQUARE|FENDY\s*WH|\bWH\b)\b/i },
];

export function detectKargoStoreCode(text: string): string {
  const hay = String(text || '').trim();
  if (!hay) return '';
  for (const p of KNOWN_STORE_PATTERNS) {
    if (p.regex.test(hay)) return p.code;
  }
  return '';
}

export function cleanKargoResi(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, '')
    .toUpperCase();
}

const ID_MONTHS: Record<string, string> = {
  jan: '01', januari: '01',
  feb: '02', februari: '02',
  mar: '03', maret: '03',
  apr: '04', april: '04',
  mei: '05', may: '05',
  jun: '06', juni: '06',
  jul: '07', juli: '07',
  agu: '08', ags: '08', aug: '08', agustus: '08',
  sep: '09', sept: '09', september: '09',
  okt: '10', oct: '10', oktober: '10',
  nov: '11', november: '11',
  des: '12', dec: '12', desember: '12',
};

export function normalizeKargoDate(raw: any): string {
  if (raw == null || raw === '') return '';
  if (typeof raw === 'number' && raw > 25000 && raw < 60000) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s) return '';

  // YYYY-MM-DD
  const iso = s.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  const dmy = s.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const mon = dmy[2].padStart(2, '0');
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${mon}-${day}`;
  }

  // DD MMM YYYY (e.g. 22 Des 2026)
  const named = s.match(/(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{2,4}))?/);
  if (named) {
    const monKey = named[2].toLowerCase();
    const mon = ID_MONTHS[monKey] || ID_MONTHS[monKey.slice(0, 3)];
    if (mon) {
      const day = named[1].padStart(2, '0');
      const yr = named[3]
        ? named[3].length === 2
          ? `20${named[3]}`
          : named[3]
        : String(new Date().getFullYear());
      return `${yr}-${mon}-${day}`;
    }
  }
  return '';
}

function parseNumberId(raw: any): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const s = String(raw || '').trim();
  if (!s) return 0;
  // Remove Rp and spaces
  let cleaned = s.replace(/Rp\.?/gi, '').replace(/\s+/g, '');
  // If formatted like 104,500 or 232.000 (thousands separator)
  if (/^\d{1,3}([.,]\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/[.,]/g, '');
  } else if (/^\d+[.,]\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/[^0-9.]/g, '');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

async function compressImageToBase64ForVision(
  file: File
): Promise<{ mimeType: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat dimuat.'));
      img.onload = () => {
        const maxDim = 1800;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ mimeType: 'image/jpeg', data: base64 });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 1. PARSER FOTO / SCREENSHOT RESI KARGO (SCM Kargo & MPS Kargo) via /api/ai (Gemini Vision)
 */
export async function parseKargoImageFile(
  file: File,
  activeVendor: KargoVendor,
  onProgress?: (msg: string) => void
): Promise<KargoParseResult> {
  try {
    onProgress?.(`Menyiapkan foto ${file.name}...`);
    const imgPayload = await compressImageToBase64ForVision(file);

    onProgress?.(`Membaca resi kargo dari ${file.name} dengan AI Vision...`);

    const systemInstruction = [
      'Anda adalah mesin ekstraksi dokumen tagihan & resi kargo (SCM Kargo / Solusi Cargo Mandiri dan MPS Kargo / Metro Parcel Service) tingkat presisi tinggi.',
      'PENTING:',
      '1. Foto bisa dalam posisi miring/terputar 90°/180°/270° — baca tetap akurat sesuai orientasi teks.',
      '2. SATU FOTO BISA BERISI 1 ATAU BEBERAPA SLIP RESI/SPB SEKALIGUS (contoh: 3 lembar SPB SCM Express dalam 1 foto). Ekstrak SEMUA slip yang terlihat sebagai elemen terpisah dalam array "records"!',
      '3. Deteksi vendor tiap slip:',
      '   - "scm" jika ada logo/teks "SCM", "SCM Express", "SOLUSI CARGO MANDIRI", atau "SURAT PENGIRIMAN BARANG (SPB)" (format resi contoh: "2026-00244997").',
      '   - "mps" jika ada logo/teks "MPS", "METRO PARCEL SERVICE", "PT. METRO TARA", atau "mpsku.com" (format resi contoh: "5205-26-001097").',
      `   - Jika tidak jelas, gunakan default "${activeVendor}".`,
      '4. Kolom wajib tiap item dalam "records":',
      '   - "vendor": "scm" atau "mps"',
      '   - "no_resi": string nomor resi/SPB tanpa spasi berlebih (contoh: "2026-00244997", "5205-26-001097")',
      '   - "tanggal_kirim": string "YYYY-MM-DD" (contoh: "22/12/26" -> "2026-12-22", "ED : 22-12-2026 14:38" -> "2026-12-22")',
      '   - "rute_asal": string kota/kode asal (contoh: "JKT", "MDN", "JKB205", "SBY")',
      '   - "rute_tujuan": string kota/kode tujuan (contoh: "MDN", "SBY501", "JKT", "BDG")',
      '   - "pengirim": string nama pengirim',
      '   - "penerima": string nama penerima / toko / PIC',
      '   - "store_code": kode store jika terlihat atau dari nama file/alamat (mis. "CWS", "PMS", "DPM", "SPM", "PHB", "GAIA", "HO/WH", atau "")',
      '   - "koli": integer jumlah koli/colly',
      '   - "berat_kg": number total berat kg (untuk MPS ambil Kg yang dicentang/lebih besar antara Dimensi & Aktual)',
      '   - "rincian_kg": string rincian berat per koli jika ada (contoh: "31, 23" atau "Dim 8.40 / Akt 10.00")',
      '   - "keterangan": string jenis barang / keterangan (contoh: "KARUNG", "1 KRG", "PAKET BESAR")',
      '   - "biaya_kirim": integer biaya kirim sebelum PPN (Rupiah murni tanpa titik/Rp)',
      '   - "ppn": integer PPN dalam Rupiah (0 jika tidak ada)',
      '   - "total_biaya": integer total biaya/Total Jumlah akhir dalam Rupiah murni (contoh: "Rp. 232.000" -> 232000, "104,500" -> 104500)',
      '5. Kembalikan HANYA JSON murni berbentuk: {"rotation_deg": 0 | 90 | 180 | 270, "records": [ ... ]} tanpa penjelasan tambahan.',
      '   - "rotation_deg": sudut rotasi searah jarum jam (0, 90, 180, atau 270) yang diperlukan agar foto tegak lurus normal dibaca (contoh: jika teks menghadap kanan/vertikal dari atas ke bawah -> 270; jika teks menghadap kiri -> 90; jika terbalik -> 180; jika sudah tegak -> 0).',
    ].join('\n');

    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: imgPayload.mimeType, data: imgPayload.data } },
              {
                text: `Nama file sumber: "${file.name}". Ekstrak seluruh slip resi/SPB kargo pada foto ini ke JSON {"records": [...]}.`,
              },
            ],
          },
        ],
        systemInstruction,
        generationConfig: {
          responseMimeType: 'application/json',
        },
        speedMode: 'fast',
        stream: false,
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson?.error || `AI Vision HTTP ${res.status}`);
    }

    const data = await res.json();
    const text =
      data?.text ||
      data?.candidates?.[0]?.content?.parts
        ?.map((p: any) => (p?.thought ? '' : p?.text || ''))
        .join('') ||
      '';

    const cleanedJson = text.replace(/```json|```/gi, '').trim();
    const jsonMatch = cleanedJson.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
    const rawList: any[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.records)
        ? parsed.records
        : [];

    const records: Array<Partial<KargoBillingRecord>> = rawList
      .map((item) => {
        const vendor: KargoVendor =
          String(item?.vendor || '').toLowerCase() === 'mps'
            ? 'mps'
            : String(item?.vendor || '').toLowerCase() === 'scm'
              ? 'scm'
              : activeVendor;
        const noResi = cleanKargoResi(item?.no_resi || '');
        const biayaKirim = Math.round(parseNumberId(item?.biaya_kirim));
        const ppn = Math.round(parseNumberId(item?.ppn));
        const totalBiaya = Math.round(parseNumberId(item?.total_biaya)) || biayaKirim + ppn;
        const penerima = String(item?.penerima || '').trim();
        const pengirim = String(item?.pengirim || '').trim();
        const storeCode =
          String(item?.store_code || '').trim().toUpperCase() ||
          detectKargoStoreCode(`${penerima} ${pengirim} ${file.name}`);

        return {
          vendor,
          no_resi: noResi,
          tanggal_kirim: normalizeKargoDate(item?.tanggal_kirim) || normalizeKargoDate(file.name),
          rute_asal: String(item?.rute_asal || '').trim().toUpperCase(),
          rute_tujuan: String(item?.rute_tujuan || '').trim().toUpperCase(),
          pengirim,
          penerima,
          store_code: storeCode,
          koli: Math.max(0, Math.round(parseNumberId(item?.koli))),
          berat_kg: Math.max(0, Number(parseNumberId(item?.berat_kg).toFixed(2))),
          rincian_kg: String(item?.rincian_kg || '').trim(),
          keterangan: String(item?.keterangan || '').trim(),
          biaya_kirim: biayaKirim || totalBiaya,
          ppn,
          total_biaya: totalBiaya,
          tanggal_bayar: '',
          status_bayar: 'belum_bayar' as const,
          foto_sj_urls: [],
          catatan: '',
          source_file: file.name,
        };
      })
      .filter((r) => Boolean(r.no_resi || r.total_biaya > 0 || r.penerima));

    const rawRot = Number(parsed?.rotation_deg) || 0;
    const normalizedRot = (([0, 90, 180, 270].includes(((rawRot % 360) + 360) % 360)
      ? ((rawRot % 360) + 360) % 360
      : 0) as 0 | 90 | 180 | 270);

    const detectedVendor: KargoVendor = records[0]?.vendor || activeVendor;

    return {
      success: records.length > 0,
      records,
      detectedVendor,
      rotationDeg: normalizedRot,
      engine: 'gemini-vision',
      error: records.length === 0 ? `Tidak ada data resi kargo yang terbaca di ${file.name}.` : undefined,
    };
  } catch (err: any) {
    return {
      success: false,
      records: [],
      detectedVendor: activeVendor,
      engine: 'gemini-vision',
      error: err?.message || `Gagal membaca foto ${file.name}.`,
    };
  }
}

/**
 * 2. PARSER EXCEL (.xlsx/.xls) & CSV (.csv) REKAP KARGO
 */
export async function parseKargoSpreadsheetFile(
  file: File,
  activeVendor: KargoVendor
): Promise<KargoParseResult> {
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) {
      return {
        success: false,
        records: [],
        detectedVendor: activeVendor,
        engine: isCsv ? 'csv' : 'xlsx',
        error: 'File tidak memiliki sheet data.',
      };
    }

    const matrix = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[firstSheet], {
      header: 1,
      defval: '',
    });

    // Cari baris header (maks 15 baris pertama)
    let headerIdx = -1;
    for (let i = 0; i < Math.min(matrix.length, 15); i++) {
      const rowText = (matrix[i] || []).map((c) => String(c || '').toLowerCase()).join(' | ');
      if (
        (rowText.includes('resi') || rowText.includes('spb') || rowText.includes('cnote')) &&
        (rowText.includes('biaya') ||
          rowText.includes('total') ||
          rowText.includes('nominal') ||
          rowText.includes('ongkir') ||
          rowText.includes('penerima') ||
          rowText.includes('tujuan'))
      ) {
        headerIdx = i;
        break;
      }
    }

    if (headerIdx === -1) headerIdx = 0;
    const headers = (matrix[headerIdx] || []).map((h) => String(h || '').trim().toLowerCase());

    const findCol = (patterns: RegExp[]): number => {
      for (const p of patterns) {
        const idx = headers.findIndex((h) => p.test(h));
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const colResi = findCol([/no\.?\s*resi/, /resi/, /spb/, /cnote/, /awb/]);
    const colTglKirim = findCol([/tgl\.?\s*kirim/, /tanggal\s*kirim/, /tanggal/, /tgl/]);
    const colVendor = findCol([/vendor/, /kargo/, /ekspedisi/, /agen/]);
    const colAsal = findCol([/asal/, /origin/, /dari/]);
    const colTujuan = findCol([/tujuan/, /dest/, /kota/]);
    const colRute = findCol([/rute/, /route/]);
    const colStore = findCol([/store/, /toko/, /cabang/]);
    const colPengirim = findCol([/pengirim/, /shipper/]);
    const colPenerima = findCol([/penerima/, /receiver/, /kepada/]);
    const colKoli = findCol([/koli/, /colly/, /qty/]);
    const colBerat = findCol([/berat/, /kg/, /weight/]);
    const colRincianKg = findCol([/rincian/]);
    const colKet = findCol([/keterangan/, /deskripsi/, /jenis\s*barang/]);
    const colBiaya = findCol([/biaya\s*kirim/, /ongkir/]);
    const colPpn = findCol([/ppn/, /pajak/]);
    const colTotal = findCol([/total\s*(biaya|jumlah|tagihan)?/, /tagihan/, /nominal/, /amount/]);
    const colTglBayar = findCol([/tgl\.?\s*(di)?bayar/, /tanggal\s*(di)?bayar/, /paid/]);
    const colCatatan = findCol([/catatan/, /note/]);

    const records: Array<Partial<KargoBillingRecord>> = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const getVal = (idx: number) => (idx >= 0 && idx < row.length ? row[idx] : '');

      const noResi = cleanKargoResi(String(getVal(colResi) || ''));
      const totalBiaya = Math.round(parseNumberId(getVal(colTotal)));
      const biayaKirim = Math.round(parseNumberId(getVal(colBiaya)));
      const ppn = Math.round(parseNumberId(getVal(colPpn)));
      const finalTotal = totalBiaya > 0 ? totalBiaya : biayaKirim + ppn;

      if (!noResi && finalTotal <= 0) continue;
      if (/^total$/i.test(noResi)) continue;

      const rawVendor = String(getVal(colVendor) || '').toLowerCase();
      const vendor: KargoVendor = rawVendor.includes('mps')
        ? 'mps'
        : rawVendor.includes('scm')
          ? 'scm'
          : activeVendor;

      let ruteAsal = String(getVal(colAsal) || '').trim().toUpperCase();
      let ruteTujuan = String(getVal(colTujuan) || '').trim().toUpperCase();
      if ((!ruteAsal || !ruteTujuan) && colRute >= 0) {
        const ruteStr = String(getVal(colRute) || '').trim();
        const parts = ruteStr.split(/[-–—>]+/).map((p) => p.trim().toUpperCase());
        if (!ruteAsal && parts[0]) ruteAsal = parts[0];
        if (!ruteTujuan && parts[1]) ruteTujuan = parts[1];
      }

      const pengirim = String(getVal(colPengirim) || '').trim();
      const penerima = String(getVal(colPenerima) || '').trim();
      const storeCode =
        String(getVal(colStore) || '').trim().toUpperCase() ||
        detectKargoStoreCode(`${penerima} ${pengirim}`);
      const tanggalBayar = normalizeKargoDate(getVal(colTglBayar));

      records.push({
        vendor,
        no_resi: noResi,
        tanggal_kirim: normalizeKargoDate(getVal(colTglKirim)),
        rute_asal: ruteAsal,
        rute_tujuan: ruteTujuan,
        pengirim,
        penerima,
        store_code: storeCode,
        koli: Math.max(0, Math.round(parseNumberId(getVal(colKoli)))),
        berat_kg: Math.max(0, Number(parseNumberId(getVal(colBerat)).toFixed(2))),
        rincian_kg: String(getVal(colRincianKg) || '').trim(),
        keterangan: String(getVal(colKet) || '').trim(),
        biaya_kirim: biayaKirim || finalTotal,
        ppn,
        total_biaya: finalTotal,
        tanggal_bayar: tanggalBayar,
        status_bayar: tanggalBayar ? 'lunas' : 'belum_bayar',
        foto_sj_urls: [],
        catatan: String(getVal(colCatatan) || '').trim(),
        source_file: file.name,
      });
    }

    return {
      success: records.length > 0,
      records,
      detectedVendor: records[0]?.vendor || activeVendor,
      engine: isCsv ? 'csv' : 'xlsx',
      error: records.length === 0 ? `Tidak ada baris tagihan kargo yang terbaca di ${file.name}.` : undefined,
    };
  } catch (err: any) {
    return {
      success: false,
      records: [],
      detectedVendor: activeVendor,
      engine: isCsv ? 'csv' : 'xlsx',
      error: err?.message || `Gagal membaca file ${file.name}.`,
    };
  }
}

export async function parseKargoFileAuto(
  file: File,
  activeVendor: KargoVendor,
  onProgress?: (msg: string) => void
): Promise<KargoParseResult> {
  const name = file.name.toLowerCase();
  if (
    file.type.startsWith('image/') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.png') ||
    name.endsWith('.webp')
  ) {
    return parseKargoImageFile(file, activeVendor, onProgress);
  }
  return parseKargoSpreadsheetFile(file, activeVendor);
}
