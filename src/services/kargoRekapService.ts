import {
  fetchSupabaseWatermark,
  getSystemDocs,
  saveSystemDoc,
} from './supabase';
import { getLocalDbMeta, setLocalDbMeta } from './localDb';
import { compressImage } from '../utils/imageCompressor';
import { uploadImageToGdrive } from './gdriveUpload';

export type KargoVendor = 'scm' | 'mps';
export type KargoPaymentStatus = 'belum_bayar' | 'lunas';

export interface KargoBillingRecord {
  id: string;
  vendor: KargoVendor;
  no_resi: string;
  tanggal_kirim: string; // YYYY-MM-DD
  rute_asal: string;
  rute_tujuan: string;
  pengirim: string;
  penerima: string;
  store_code: string;
  koli: number;
  berat_kg: number;
  rincian_kg: string;
  keterangan: string;
  biaya_kirim: number;
  ppn: number;
  total_biaya: number;
  tanggal_bayar: string; // YYYY-MM-DD atau "" jika belum dibayar
  status_bayar: KargoPaymentStatus;
  foto_sj_urls: string[];
  catatan: string;
  source_file?: string;
  created_by?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface KargoVendorMeta {
  id: KargoVendor;
  label: string;
  shortLabel: string;
  companyName: string;
  docSectionId: string;
  idbKey: string;
  exportPrefix: string;
  description: string;
}

export const KARGO_VENDOR_CONFIG: Record<KargoVendor, KargoVendorMeta> = {
  scm: {
    id: 'scm',
    label: 'SCM Kargo',
    shortLabel: 'SCM Kargo',
    companyName: 'Solusi Cargo Mandiri (SCM Express)',
    docSectionId: 'wms_kargo_billing_scm_v1',
    idbKey: 'wms_kargo_billing_idb_scm_v1',
    exportPrefix: 'Tagihan_SCM_Kargo',
    description: 'Surat Pengiriman Barang (SPB) Solusi Cargo Mandiri (JKT–MDN / MDN–JKT & rute Sumatra)',
  },
  mps: {
    id: 'mps',
    label: 'MPS Kargo',
    shortLabel: 'MPS Kargo',
    companyName: 'Metro Parcel Service (PT. Metro Tara)',
    docSectionId: 'wms_kargo_billing_mps_v1',
    idbKey: 'wms_kargo_billing_idb_mps_v1',
    exportPrefix: 'Tagihan_MPS_Kargo',
    description: 'Resi General Cargo Metro Parcel Service (JKT–SBY / SBY–JKT / BDG & rute Jawa)',
  },
};

const SWR_TTL_MS = 60_000;

interface KargoCacheEntry {
  records: KargoBillingRecord[];
  watermark: string;
  ts: number;
}

const memoryCache: Partial<Record<KargoVendor, KargoCacheEntry>> = {};
const inflightMap: Partial<Record<KargoVendor, Promise<KargoBillingRecord[]>>> = {};

export function normalizeKargoResiKey(raw?: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function normalizeRecord(raw: any, vendor: KargoVendor): KargoBillingRecord {
  const nowIso = new Date().toISOString();
  const tanggalBayar = String(raw?.tanggal_bayar || '').trim();
  const biayaKirim = Math.max(0, Math.round(Number(raw?.biaya_kirim) || 0));
  const ppn = Math.max(0, Math.round(Number(raw?.ppn) || 0));
  const rawTotal = Math.max(0, Math.round(Number(raw?.total_biaya) || 0));
  const totalBiaya = rawTotal > 0 ? rawTotal : biayaKirim + ppn;

  const fotoUrls = Array.isArray(raw?.foto_sj_urls)
    ? Array.from(
        new Set(
          raw.foto_sj_urls
            .map((u: any) => String(u || '').trim())
            .filter((u: string) => u.length > 0)
        )
      )
    : [];

  return {
    id:
      String(raw?.id || '').trim() ||
      `KRG-${vendor.toUpperCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    vendor,
    no_resi: String(raw?.no_resi || '').trim(),
    tanggal_kirim: String(raw?.tanggal_kirim || '').trim(),
    rute_asal: String(raw?.rute_asal || '').trim().toUpperCase(),
    rute_tujuan: String(raw?.rute_tujuan || '').trim().toUpperCase(),
    pengirim: String(raw?.pengirim || '').trim(),
    penerima: String(raw?.penerima || '').trim(),
    store_code: String(raw?.store_code || '').trim().toUpperCase(),
    koli: Math.max(0, Number(raw?.koli) || 0),
    berat_kg: Math.max(0, Number(raw?.berat_kg) || 0),
    rincian_kg: String(raw?.rincian_kg || '').trim(),
    keterangan: String(raw?.keterangan || '').trim(),
    biaya_kirim: biayaKirim > 0 ? biayaKirim : totalBiaya,
    ppn,
    total_biaya: totalBiaya,
    tanggal_bayar: tanggalBayar,
    status_bayar: tanggalBayar ? 'lunas' : 'belum_bayar',
    foto_sj_urls: fotoUrls as string[],
    catatan: String(raw?.catatan || '').trim(),
    source_file: raw?.source_file ? String(raw.source_file) : undefined,
    created_by: raw?.created_by ? String(raw.created_by) : undefined,
    updated_by: raw?.updated_by ? String(raw.updated_by) : undefined,
    created_at: String(raw?.created_at || nowIso),
    updated_at: String(raw?.updated_at || nowIso),
  };
}

function sortKargoRecordsDesc(list: KargoBillingRecord[]): KargoBillingRecord[] {
  return [...list].sort((a, b) => {
    const da = a.tanggal_kirim || '';
    const db = b.tanggal_kirim || '';
    if (da !== db) return db.localeCompare(da);
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
}

async function readLocalSnapshot(vendor: KargoVendor): Promise<KargoCacheEntry | null> {
  try {
    const cfg = KARGO_VENDOR_CONFIG[vendor];
    const snap = await getLocalDbMeta<KargoCacheEntry>(cfg.idbKey);
    if (snap && Array.isArray(snap.records)) {
      return {
        records: snap.records.map((r) => normalizeRecord(r, vendor)),
        watermark: String(snap.watermark || ''),
        ts: Number(snap.ts) || 0,
      };
    }
  } catch {}
  return null;
}

async function writeLocalSnapshot(vendor: KargoVendor, entry: KargoCacheEntry): Promise<void> {
  memoryCache[vendor] = entry;
  try {
    const cfg = KARGO_VENDOR_CONFIG[vendor];
    await setLocalDbMeta(cfg.idbKey, entry);
  } catch {}
}

export async function getCachedKargoRecords(vendor: KargoVendor): Promise<KargoBillingRecord[]> {
  if (memoryCache[vendor]?.records) return memoryCache[vendor]!.records;
  const local = await readLocalSnapshot(vendor);
  if (local) {
    memoryCache[vendor] = local;
    return local.records;
  }
  return [];
}

/**
 * Watermark-gated fetch (~150B probe) + 60s SWR + IndexedDB cache.
 * Zero-waste egress: tidak menarik payload JSON jika updated_at belum berubah.
 */
export async function fetchKargoRecords(
  vendor: KargoVendor,
  forceRefresh = false
): Promise<KargoBillingRecord[]> {
  const cfg = KARGO_VENDOR_CONFIG[vendor];
  const now = Date.now();

  if (!forceRefresh && memoryCache[vendor] && now - memoryCache[vendor]!.ts < SWR_TTL_MS) {
    return memoryCache[vendor]!.records;
  }

  if (inflightMap[vendor]) {
    return inflightMap[vendor]!;
  }

  const task = (async (): Promise<KargoBillingRecord[]> => {
    const localSnap = memoryCache[vendor] || (await readLocalSnapshot(vendor));

    // Probe watermark ringan (~150B)
    if (!forceRefresh && localSnap && localSnap.watermark) {
      try {
        const wm = await fetchSupabaseWatermark(
          'wms_system_docs',
          'updated_at',
          `section_id=eq.${encodeURIComponent(cfg.docSectionId)}`
        );
        if (wm && wm.latestMarker === localSnap.watermark) {
          const refreshed: KargoCacheEntry = { ...localSnap, ts: Date.now() };
          memoryCache[vendor] = refreshed;
          return refreshed.records;
        }
      } catch {}
    }

    try {
      const docs = await getSystemDocs(cfg.docSectionId, true);
      const doc = docs.find((d) => d.section_id === cfg.docSectionId);
      if (!doc || !doc.content) {
        const emptyEntry: KargoCacheEntry = {
          records: [],
          watermark: doc?.updated_at || '',
          ts: Date.now(),
        };
        await writeLocalSnapshot(vendor, emptyEntry);
        return [];
      }

      let parsed: any = null;
      try {
        parsed = JSON.parse(doc.content);
      } catch {
        parsed = [];
      }
      const rawArr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.records)
          ? parsed.records
          : [];
      const records = sortKargoRecordsDesc(rawArr.map((r: any) => normalizeRecord(r, vendor)));
      const entry: KargoCacheEntry = {
        records,
        watermark: doc.updated_at || new Date().toISOString(),
        ts: Date.now(),
      };
      await writeLocalSnapshot(vendor, entry);
      return records;
    } catch (err) {
      if (localSnap?.records) return localSnap.records;
      throw err;
    }
  })();

  inflightMap[vendor] = task;
  try {
    return await task;
  } finally {
    delete inflightMap[vendor];
  }
}

export async function saveKargoRecords(
  vendor: KargoVendor,
  records: KargoBillingRecord[],
  actor: string
): Promise<KargoBillingRecord[]> {
  const cfg = KARGO_VENDOR_CONFIG[vendor];
  const sorted = sortKargoRecordsDesc(records.map((r) => normalizeRecord(r, vendor)));
  const nowIso = new Date().toISOString();

  await saveSystemDoc({
    section_id: cfg.docSectionId,
    content: JSON.stringify({ version: 1, vendor, records: sorted }),
    updated_at: nowIso,
    updated_by: actor || 'Admin',
  });

  await writeLocalSnapshot(vendor, {
    records: sorted,
    watermark: nowIso,
    ts: Date.now(),
  });

  return sorted;
}

export async function upsertKargoRecords(
  vendor: KargoVendor,
  incoming: Array<Partial<KargoBillingRecord>>,
  actor: string
): Promise<{
  records: KargoBillingRecord[];
  insertedCount: number;
  updatedCount: number;
}> {
  const existing = await fetchKargoRecords(vendor, false);
  const byResi = new Map<string, KargoBillingRecord>();
  const byId = new Map<string, KargoBillingRecord>();

  for (const r of existing) {
    byId.set(r.id, r);
    const k = normalizeKargoResiKey(r.no_resi);
    if (k) byResi.set(k, r);
  }

  let insertedCount = 0;
  let updatedCount = 0;
  const nowIso = new Date().toISOString();

  for (const raw of incoming) {
    const clean = normalizeRecord(
      {
        ...raw,
        vendor,
        created_by: raw.created_by || actor,
        updated_by: actor,
        updated_at: nowIso,
      },
      vendor
    );
    const key = normalizeKargoResiKey(clean.no_resi);
    const match = (key && byResi.get(key)) || (raw.id ? byId.get(raw.id) : undefined);

    if (match) {
      const mergedPhotos = Array.from(new Set([...match.foto_sj_urls, ...clean.foto_sj_urls]));
      const mergedTanggalBayar = clean.tanggal_bayar || match.tanggal_bayar;
      const merged: KargoBillingRecord = normalizeRecord(
        {
          ...match,
          ...clean,
          id: match.id,
          created_at: match.created_at,
          created_by: match.created_by,
          tanggal_bayar: mergedTanggalBayar,
          foto_sj_urls: mergedPhotos,
          updated_by: actor,
          updated_at: nowIso,
        },
        vendor
      );
      byId.set(merged.id, merged);
      if (key) byResi.set(key, merged);
      updatedCount++;
    } else {
      byId.set(clean.id, clean);
      if (key) byResi.set(key, clean);
      insertedCount++;
    }
  }

  const saved = await saveKargoRecords(vendor, Array.from(byId.values()), actor);
  return { records: saved, insertedCount, updatedCount };
}

export async function updateKargoRecord(
  vendor: KargoVendor,
  id: string,
  patch: Partial<KargoBillingRecord>,
  actor: string
): Promise<KargoBillingRecord[]> {
  const existing = await fetchKargoRecords(vendor, false);
  const nowIso = new Date().toISOString();
  const next = existing.map((r) => {
    if (r.id !== id) return r;
    const tanggalBayar =
      patch.tanggal_bayar !== undefined ? String(patch.tanggal_bayar || '').trim() : r.tanggal_bayar;
    return normalizeRecord(
      {
        ...r,
        ...patch,
        id: r.id,
        vendor,
        tanggal_bayar: tanggalBayar,
        status_bayar: tanggalBayar ? 'lunas' : 'belum_bayar',
        updated_by: actor,
        updated_at: nowIso,
      },
      vendor
    );
  });
  return saveKargoRecords(vendor, next, actor);
}

export async function batchMarkKargoPaid(
  vendor: KargoVendor,
  ids: string[],
  tanggalBayar: string,
  actor: string
): Promise<KargoBillingRecord[]> {
  const idSet = new Set(ids);
  const existing = await fetchKargoRecords(vendor, false);
  const cleanDate = String(tanggalBayar || '').trim();
  const nowIso = new Date().toISOString();
  const next = existing.map((r) => {
    if (!idSet.has(r.id)) return r;
    return normalizeRecord(
      {
        ...r,
        tanggal_bayar: cleanDate,
        status_bayar: cleanDate ? 'lunas' : 'belum_bayar',
        updated_by: actor,
        updated_at: nowIso,
      },
      vendor
    );
  });
  return saveKargoRecords(vendor, next, actor);
}

export async function deleteKargoRecords(
  vendor: KargoVendor,
  ids: string[],
  actor: string
): Promise<KargoBillingRecord[]> {
  const idSet = new Set(ids);
  const existing = await fetchKargoRecords(vendor, false);
  const next = existing.filter((r) => !idSet.has(r.id));
  return saveKargoRecords(vendor, next, actor);
}

async function rotateDataUrlIfNeeded(dataUrl: string, rotationDeg: number): Promise<string> {
  const deg = ((rotationDeg % 360) + 360) % 360;
  if (deg === 0) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      const swap = deg === 90 || deg === 270;
      const canvas = document.createElement('canvas');
      canvas.width = swap ? img.height : img.width;
      canvas.height = swap ? img.width : img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      resolve(canvas.toDataURL('image/webp', 0.82));
    };
    img.src = dataUrl;
  });
}

/**
 * Kompres foto SJ ke WebP (plus auto-rotate bila miring) dan unggah ke Google Drive (folder "Tagihan Kargo SJ") via GAS.
 */
export async function uploadKargoSjPhoto(
  file: File,
  vendor: KargoVendor,
  resiHint?: string,
  rotationDeg = 0
): Promise<string> {
  const compressed = await compressImage(file, 1280, 0.78);
  const finalDataUrl = await rotateDataUrlIfNeeded(compressed.dataUrl, rotationDeg);
  const safeResi = String(resiHint || 'SJ')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 32);
  const fileName = `KARGO_${vendor.toUpperCase()}_${safeResi}_${Date.now()}.webp`;
  const res = await uploadImageToGdrive(finalDataUrl, fileName, 'Tagihan Kargo SJ');
  if (!res.success || !res.url || res.url.startsWith('data:')) {
    throw new Error(res.error || 'Gagal mengunggah foto SJ ke Google Drive.');
  }
  return res.url;
}

/**
 * Format angka Rupiah rapi.
 */
export function formatRupiahKargo(val: number): string {
  return `Rp ${Math.round(Number(val) || 0).toLocaleString('id-ID')}`;
}

/**
 * Export Excel (.xlsx) formal untuk Finance — 0 byte egress tambahan.
 */
export async function exportKargoToExcel(
  records: KargoBillingRecord[],
  vendor: KargoVendor,
  periodLabel = 'Semua Periode'
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const cfg = KARGO_VENDOR_CONFIG[vendor];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(cfg.shortLabel, {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
    views: [{ state: 'frozen', ySplit: 6 }],
  });

  ws.mergeCells('A1:M1');
  ws.getCell('A1').value = `CHOCOCHIPS — REKAPITULASI TAGIHAN ${cfg.label.toUpperCase()}`;
  ws.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };

  ws.mergeCells('A2:M2');
  ws.getCell('A2').value = `${cfg.companyName} · Periode: ${periodLabel} · Total ${records.length} resi`;
  ws.getCell('A2').font = { size: 10, color: { argb: 'FF475569' } };

  const totalBiayaAll = records.reduce((s, r) => s + (r.total_biaya || 0), 0);
  const totalLunas = records
    .filter((r) => r.status_bayar === 'lunas')
    .reduce((s, r) => s + (r.total_biaya || 0), 0);
  const totalBelum = totalBiayaAll - totalLunas;

  ws.mergeCells('A4:M4');
  ws.getCell('A4').value = `Total Tagihan: ${formatRupiahKargo(totalBiayaAll)}  |  Sudah Dibayar: ${formatRupiahKargo(
    totalLunas
  )}  |  Belum Dibayar: ${formatRupiahKargo(totalBelum)}`;
  ws.getCell('A4').font = { bold: true, size: 10, color: { argb: 'FF1E293B' } };

  const headers = [
    'No',
    'Tgl Kirim',
    'No. Resi / SPB',
    'Rute',
    'Store',
    'Pengirim',
    'Penerima',
    'Koli',
    'Berat (Kg)',
    'Total Biaya',
    'Tgl Dibayar',
    'Status Bayar',
    'Link Foto SJ',
  ];

  const headerRow = ws.getRow(6);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E293B' } },
      bottom: { style: 'thin', color: { argb: 'FF1E293B' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  const startRow = 7;
  records.forEach((r, idx) => {
    const rowNum = startRow + idx;
    const row = ws.getRow(rowNum);
    const rute = [r.rute_asal, r.rute_tujuan].filter(Boolean).join(' - ') || '-';
    row.values = [
      idx + 1,
      r.tanggal_kirim || '-',
      r.no_resi || '-',
      rute,
      r.store_code || '-',
      r.pengirim || '-',
      r.penerima || '-',
      r.koli || 0,
      r.berat_kg || 0,
      r.total_biaya || 0,
      r.tanggal_bayar || '-',
      r.status_bayar === 'lunas' ? 'Lunas' : 'Belum Bayar',
      r.foto_sj_urls.join('\n') || '-',
    ];
    row.getCell(3).numFmt = '@';
    row.getCell(10).numFmt = '"Rp "#,##0';
    row.eachCell((cell, colNumber) => {
      cell.font = { size: 9.5, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colNumber === 1 || colNumber === 2 || colNumber === 5 || colNumber === 8 || colNumber === 9 || colNumber === 11 || colNumber === 12
            ? 'center'
            : colNumber === 10
              ? 'right'
              : 'left',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });
  });

  const totalRowNum = startRow + records.length;
  const totalRow = ws.getRow(totalRowNum);
  totalRow.getCell(1).value = 'TOTAL';
  ws.mergeCells(`A${totalRowNum}:G${totalRowNum}`);
  totalRow.getCell(8).value = { formula: `SUM(H${startRow}:H${totalRowNum - 1})` };
  totalRow.getCell(9).value = { formula: `SUM(I${startRow}:I${totalRowNum - 1})` };
  totalRow.getCell(10).value = { formula: `SUM(J${startRow}:J${totalRowNum - 1})` };
  totalRow.getCell(10).numFmt = '"Rp "#,##0';
  totalRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1E293B' } },
      bottom: { style: 'medium', color: { argb: 'FF1E293B' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  ws.columns = [
    { width: 5 },
    { width: 12 },
    { width: 18 },
    { width: 13 },
    { width: 9 },
    { width: 22 },
    { width: 24 },
    { width: 7 },
    { width: 10 },
    { width: 16 },
    { width: 13 },
    { width: 13 },
    { width: 28 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cfg.exportPrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

function extractGdriveFileId(url: string): string | null {
  const s = String(url || '').trim();
  const m =
    s.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/) ||
    s.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
    s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

async function loadImageUrlAsJpegForPdf(
  url: string,
  rotationDeg = 0
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const fileId = extractGdriveFileId(url);
  const candidates = fileId
    ? [
        `https://lh3.googleusercontent.com/d/${fileId}=w1400`,
        `https://drive.google.com/thumbnail?id=${fileId}&sz=w1400`,
        url,
      ]
    : [url];

  const renderImgToJpeg = (img: HTMLImageElement): { dataUrl: string; width: number; height: number } | null => {
    const deg = ((rotationDeg % 360) + 360) % 360;
    const swap = deg === 90 || deg === 270;
    const maxDim = 1200;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    const canvas = document.createElement('canvas');
    canvas.width = swap ? h : w;
    canvas.height = swap ? w : h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    try {
      return {
        dataUrl: canvas.toDataURL('image/jpeg', 0.84),
        width: canvas.width,
        height: canvas.height,
      };
    } catch {
      return null;
    }
  };

  for (const candidate of candidates) {
    // 1. Try fetch -> Blob -> ObjectURL (cleanest CORS)
    try {
      const resp = await fetch(candidate, { mode: 'cors' });
      if (resp.ok) {
        const blob = await resp.blob();
        const objUrl = URL.createObjectURL(blob);
        try {
          const loaded = await new Promise<{ dataUrl: string; width: number; height: number } | null>((resolve) => {
            const img = new Image();
            img.onload = () => resolve(renderImgToJpeg(img));
            img.onerror = () => resolve(null);
            img.src = objUrl;
          });
          if (loaded) return loaded;
        } finally {
          URL.revokeObjectURL(objUrl);
        }
      }
    } catch {}

    // 2. Fallback: <img crossOrigin="anonymous">
    const viaImg = await new Promise<{ dataUrl: string; width: number; height: number } | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(renderImgToJpeg(img));
      img.onerror = () => resolve(null);
      img.src = candidate;
    });
    if (viaImg) return viaImg;
  }
  return null;
}

export interface KargoPdfExportOptions {
  periodLabel?: string;
  attachPhotos?: boolean;
  photosPerPage?: 1 | 2;
  photoRotations?: Record<string, number>;
  onProgress?: (msg: string) => void;
}

/**
 * Export PDF (Landscape A4) formal untuk Finance — opsional menempelkan Foto SJ langsung ke halaman lampiran PDF.
 */
export async function exportKargoToPdf(
  records: KargoBillingRecord[],
  vendor: KargoVendor,
  options: string | KargoPdfExportOptions = 'Semua Periode'
): Promise<{ attachedPhotos: number; failedPhotos: number }> {
  const opts: KargoPdfExportOptions =
    typeof options === 'string' ? { periodLabel: options, attachPhotos: true } : options;
  const periodLabel = opts.periodLabel || 'Semua Periode';
  const attachPhotos = opts.attachPhotos !== false;
  const photosPerPage: 1 | 2 = opts.photosPerPage === 2 ? 2 : 1;
  const photoRotations = opts.photoRotations || {};

  opts.onProgress?.('Menyiapkan dokumen PDF...');
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const cfg = KARGO_VENDOR_CONFIG[vendor];
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(`CHOCOCHIPS — REKAPITULASI TAGIHAN ${cfg.label.toUpperCase()}`, 14, 15);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  const totalBiaya = records.reduce((s, r) => s + (r.total_biaya || 0), 0);
  const totalLunas = records
    .filter((r) => r.status_bayar === 'lunas')
    .reduce((s, r) => s + (r.total_biaya || 0), 0);
  doc.text(
    `${cfg.companyName}  |  Periode: ${periodLabel}  |  ${records.length} resi  |  Total: ${formatRupiahKargo(
      totalBiaya
    )}  |  Lunas: ${formatRupiahKargo(totalLunas)}  |  Belum Bayar: ${formatRupiahKargo(totalBiaya - totalLunas)}`,
    14,
    21
  );

  autoTable(doc, {
    startY: 26,
    head: [
      [
        'No',
        'Tgl Kirim',
        'No. Resi / SPB',
        'Rute',
        'Store',
        'Pengirim',
        'Penerima',
        'Koli',
        'Kg',
        'Total Biaya',
        'Tgl Bayar',
        'Status',
        'Foto SJ',
      ],
    ],
    body: records.map((r, i) => [
      String(i + 1),
      r.tanggal_kirim || '-',
      r.no_resi || '-',
      [r.rute_asal, r.rute_tujuan].filter(Boolean).join('-') || '-',
      r.store_code || '-',
      r.pengirim || '-',
      r.penerima || '-',
      String(r.koli || 0),
      String(r.berat_kg || 0),
      formatRupiahKargo(r.total_biaya),
      r.tanggal_bayar || '-',
      r.status_bayar === 'lunas' ? 'Lunas' : 'Belum',
      r.foto_sj_urls.length > 0 ? `${r.foto_sj_urls.length} Foto` : '-',
    ]),
    styles: { fontSize: 7.5, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 19 },
      2: { font: 'courier', cellWidth: 28 },
      3: { halign: 'center', cellWidth: 18 },
      4: { halign: 'center', cellWidth: 12 },
      7: { halign: 'center', cellWidth: 10 },
      8: { halign: 'center', cellWidth: 12 },
      9: { halign: 'right', cellWidth: 25 },
      10: { halign: 'center', cellWidth: 19 },
      11: { halign: 'center', cellWidth: 14 },
      12: { halign: 'center', cellWidth: 14 },
    },
    foot: [
      [
        '',
        '',
        'TOTAL TAGIHAN',
        '',
        '',
        '',
        '',
        String(records.reduce((s, r) => s + (r.koli || 0), 0)),
        String(Number(records.reduce((s, r) => s + (r.berat_kg || 0), 0).toFixed(1))),
        formatRupiahKargo(totalBiaya),
        '',
        '',
        '',
      ],
    ],
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
  });

  // Lampiran Foto SJ langsung di PDF (tanpa blok tanda tangan; tata letak rapi & proporsional)
  let attachedPhotos = 0;
  let failedPhotos = 0;
  if (attachPhotos) {
    const photoGroups: Array<{ url: string; recs: KargoBillingRecord[] }> = [];
    const byUrl = new Map<string, { url: string; recs: KargoBillingRecord[] }>();
    for (const r of records) {
      for (const url of r.foto_sj_urls) {
        const cleanUrl = String(url || '').trim();
        if (!cleanUrl) continue;
        const existing = byUrl.get(cleanUrl);
        if (existing) {
          existing.recs.push(r);
        } else {
          const entry = { url: cleanUrl, recs: [r] };
          byUrl.set(cleanUrl, entry);
          photoGroups.push(entry);
        }
      }
    }

    if (photoGroups.length > 0) {
      const pageW = 297;
      const marginX = 12;
      const contentW = pageW - marginX * 2; // 273mm
      const topY = 22;
      const contentH = 175;
      const headerH = 13;

      const drawPhotoCard = (
        group: { url: string; recs: KargoBillingRecord[] },
        idx: number,
        loaded: { dataUrl: string; width: number; height: number } | null,
        x: number,
        y: number,
        w: number,
        h: number
      ) => {
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        doc.rect(x, y, w, h);

        doc.setFillColor(241, 245, 249);
        doc.rect(x, y, w, headerH, 'F');

        const resiList = group.recs.map((r) => r.no_resi || '-').join(', ');
        const sumAmount = group.recs.reduce((s, r) => s + (r.total_biaya || 0), 0);
        const stores = Array.from(new Set(group.recs.map((r) => r.store_code).filter(Boolean))).join(', ');
        const dates = Array.from(new Set(group.recs.map((r) => r.tanggal_kirim).filter(Boolean))).join(', ');
        const maxTitleChars = w > 200 ? 115 : 52;
        const maxSubChars = w > 200 ? 135 : 72;

        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(
          `#${idx + 1} | Resi: ${resiList.slice(0, maxTitleChars)}${resiList.length > maxTitleChars ? '...' : ''}`,
          x + 3,
          y + 5.2
        );
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        const subLine = `${dates || '-'}${stores ? ` | ${stores}` : ''} | ${formatRupiahKargo(sumAmount)} | ${
          group.recs[0]?.penerima || '-'
        }`;
        doc.text(subLine.slice(0, maxSubChars), x + 3, y + 10.5);

        const imgAreaX = x + 3;
        const imgAreaY = y + headerH + 3;
        const imgAreaW = w - 6;
        const imgAreaH = h - headerH - 6;

        if (loaded) {
          const ratio = Math.min(imgAreaW / loaded.width, imgAreaH / loaded.height);
          const drawW = loaded.width * ratio;
          const drawH = loaded.height * ratio;
          const drawX = imgAreaX + (imgAreaW - drawW) / 2;
          const drawY = imgAreaY + (imgAreaH - drawH) / 2;
          doc.addImage(loaded.dataUrl, 'JPEG', drawX, drawY, drawW, drawH, undefined, 'FAST');
          attachedPhotos++;
        } else {
          failedPhotos++;
          doc.setFontSize(8.5);
          doc.setTextColor(180, 83, 9);
          doc.text('Foto tidak dapat dimuat otomatis (CORS/koneksi).', x + 4, imgAreaY + 12);
          doc.setTextColor(37, 99, 235);
          doc.textWithLink('Buka Foto SJ di Google Drive', x + 4, imgAreaY + 19, { url: group.url });
        }
      };

      const addLampiranPageHeader = () => {
        doc.addPage();
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(
          `LAMPIRAN FOTO SURAT JALAN / RESI — ${cfg.label.toUpperCase()} (${periodLabel})`,
          marginX,
          14
        );
      };

      if (photosPerPage === 1) {
        for (let i = 0; i < photoGroups.length; i++) {
          const group = photoGroups[i];
          opts.onProgress?.(`Menempelkan foto SJ ${i + 1}/${photoGroups.length} ke PDF...`);
          addLampiranPageHeader();
          const loaded = await loadImageUrlAsJpegForPdf(group.url, photoRotations[group.url] || 0);
          drawPhotoCard(group, i, loaded, marginX, topY, contentW, contentH);
        }
      } else {
        for (let i = 0; i < photoGroups.length; i += 2) {
          const pair = photoGroups.slice(i, i + 2);
          addLampiranPageHeader();
          const loadedPair: Array<{ dataUrl: string; width: number; height: number } | null> = [];
          for (let j = 0; j < pair.length; j++) {
            opts.onProgress?.(`Menempelkan foto SJ ${i + j + 1}/${photoGroups.length} ke PDF...`);
            loadedPair.push(
              await loadImageUrlAsJpegForPdf(pair[j].url, photoRotations[pair[j].url] || 0)
            );
          }

          if (pair.length === 1) {
            drawPhotoCard(pair[0], i, loadedPair[0], marginX, topY, contentW, contentH);
          } else {
            const bothLandscape = loadedPair.every((l) => l && l.width >= l.height * 1.15);
            if (bothLandscape) {
              const gapY = 5;
              const rowH = (contentH - gapY) / 2;
              drawPhotoCard(pair[0], i, loadedPair[0], marginX, topY, contentW, rowH);
              drawPhotoCard(pair[1], i + 1, loadedPair[1], marginX, topY + rowH + gapY, contentW, rowH);
            } else {
              const gapX = 6;
              const colW = (contentW - gapX) / 2;
              drawPhotoCard(pair[0], i, loadedPair[0], marginX, topY, colW, contentH);
              drawPhotoCard(pair[1], i + 1, loadedPair[1], marginX + colW + gapX, topY, colW, contentH);
            }
          }
        }
      }
    }
  }

  // Footer nomor halaman di semua halaman
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Halaman ${p} dari ${totalPages}`, 285, 204, { align: 'right' });
  }

  doc.save(`${cfg.exportPrefix}_${new Date().toISOString().slice(0, 10)}.pdf`);
  return { attachedPhotos, failedPhotos };
}
