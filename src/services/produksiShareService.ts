import { PenerimaanProduksiItem, ProductItem } from '../types';
import {
  MatrixColorGroup,
  MatrixProductBlock,
  MatrixSizeItem,
} from '../components/penerimaan/ProduksiSpreadsheetView';
import {
  getCachedProduksiQtyNotaMapSync,
  getRecountAuditMap,
  getSystemDocs,
  saveSystemDoc,
} from './supabase';
import {
  extractIsoDateFromSlot,
  formatRecountLogEntry,
  sortMatrixBlocksNewestFirst,
} from './gasProduksiSync';
import { sendFonnteMessage, normalizeWhatsAppNumber } from './whatsapp';
import { DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL } from './returBarangService';
import { buildProduksiModernExcelBuffer } from '../utils/excelProduksiExporter';
import { lookupProductBySku } from '../utils/productLookup';

export interface ProduksiShareWaPreset {
  id: string;
  label: string;
  target: string; // No HP atau Group ID (@g.us)
  type: 'phone' | 'group';
  categoryScope?: 'ALL' | 'CMT' | 'Kargo';
}

export interface ProduksiShareSettings {
  wa_presets: ProduksiShareWaPreset[];
  default_wa_target_cmt: string;
  default_wa_target_kargo: string;
  default_email_to_cmt: string;
  default_email_cc_cmt: string;
  default_email_to_kargo: string;
  default_email_cc_kargo: string;
  email_from_name: string;
  email_signature: string;
  gas_email_url: string;
  include_excel_images: boolean;
  updated_at?: string;
}

const SETTINGS_SECTION_ID = 'produksi_share_settings_v1';
const SETTINGS_LS_KEY = 'wms_produksi_share_settings_v1';
const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MAX_EMAIL_ATTACHMENT_BASE64_BYTES = 8 * 1024 * 1024; // ~8 MB batas aman JSON payload GAS

export const DEFAULT_PRODUKSI_SHARE_SETTINGS: ProduksiShareSettings = {
  wa_presets: [],
  default_wa_target_cmt: '',
  default_wa_target_kargo: '',
  default_email_to_cmt: '',
  default_email_cc_cmt: '',
  default_email_to_kargo: '',
  default_email_cc_kargo: '',
  email_from_name: 'Chocochips - Penerimaan Produksi',
  email_signature: 'Tim Gudang & Produksi Chocochips',
  gas_email_url: DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL,
  include_excel_images: true,
};

let memorySettingsCache: ProduksiShareSettings | null = null;
let memorySettingsLoadedAt = 0;
let settingsInflight: Promise<ProduksiShareSettings> | null = null;

function mergeSettings(raw: Partial<ProduksiShareSettings> | null | undefined): ProduksiShareSettings {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    ...DEFAULT_PRODUKSI_SHARE_SETTINGS,
    ...obj,
    wa_presets: Array.isArray(obj.wa_presets)
      ? obj.wa_presets
          .filter((p) => p && typeof p.target === 'string' && p.target.trim().length > 0)
          .map((p) => ({
            id: String(p.id || `wa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
            label: String(p.label || p.target).trim(),
            target: String(p.target).trim(),
            type: p.type === 'group' || String(p.target).includes('@g.us') ? 'group' : 'phone',
            categoryScope:
              p.categoryScope === 'CMT' || p.categoryScope === 'Kargo' ? p.categoryScope : 'ALL',
          }))
      : [],
    email_from_name: String(obj.email_from_name || DEFAULT_PRODUKSI_SHARE_SETTINGS.email_from_name).trim(),
    email_signature: String(obj.email_signature || DEFAULT_PRODUKSI_SHARE_SETTINGS.email_signature).trim(),
    gas_email_url: String(obj.gas_email_url || DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL).trim(),
    include_excel_images:
      obj.include_excel_images !== undefined ? Boolean(obj.include_excel_images) : true,
  };
}

export function getCachedProduksiShareSettingsSync(): ProduksiShareSettings {
  if (memorySettingsCache) return memorySettingsCache;
  try {
    const raw = localStorage.getItem(SETTINGS_LS_KEY);
    if (raw) {
      const parsed = mergeSettings(JSON.parse(raw));
      memorySettingsCache = parsed;
      return parsed;
    }
  } catch {}
  return DEFAULT_PRODUKSI_SHARE_SETTINGS;
}

export async function fetchProduksiShareSettings(force = false): Promise<ProduksiShareSettings> {
  const now = Date.now();
  if (!force && memorySettingsCache && now - memorySettingsLoadedAt < 60_000) {
    return memorySettingsCache;
  }
  if (!force && settingsInflight) return settingsInflight;

  settingsInflight = (async () => {
    try {
      const docs = await getSystemDocs(SETTINGS_SECTION_ID, force);
      if (docs.length > 0 && docs[0].content) {
        const merged = mergeSettings(JSON.parse(docs[0].content));
        memorySettingsCache = merged;
        memorySettingsLoadedAt = Date.now();
        try {
          localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(merged));
        } catch {}
        return merged;
      }
    } catch (err) {
      console.warn('[produksiShareService] Gagal membaca pengaturan dari Supabase:', err);
    }
    const local = getCachedProduksiShareSettingsSync();
    memorySettingsLoadedAt = Date.now();
    return local;
  })().finally(() => {
    settingsInflight = null;
  });

  return settingsInflight;
}

export async function saveProduksiShareSettings(
  next: ProduksiShareSettings,
  actor = 'Admin'
): Promise<ProduksiShareSettings> {
  const clean: ProduksiShareSettings = mergeSettings({
    ...next,
    updated_at: new Date().toISOString(),
  });
  memorySettingsCache = clean;
  memorySettingsLoadedAt = Date.now();
  try {
    localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(clean));
  } catch {}
  try {
    await saveSystemDoc({
      section_id: SETTINGS_SECTION_ID,
      content: JSON.stringify(clean),
      updated_by: actor,
      updated_at: clean.updated_at,
    });
  } catch (err) {
    console.warn('[produksiShareService] Pengaturan disimpan lokal, sinkronisasi cloud tertunda:', err);
  }
  return clean;
}

export function parseTargetList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw || '').split(/[,;\n]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function normalizeProductCode(code: string | undefined | null): string {
  if (!code) return 'TANPA_KODE';
  return String(code)
    .replace(/[\u200B-\u200D\uFEFF\u00A0\r\n\t]/g, '')
    .trim()
    .toUpperCase();
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeProduksiPhotoUrl(rawUrl?: string, width = 240): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  const m =
    s.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/) ||
    s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m && m[1]) {
    return `https://lh3.googleusercontent.com/d/${m[1]}=w${width}`;
  }
  return s;
}

function formatSlotShortLabel(slot: string): { dateText: string; sjText: string } {
  const raw = String(slot || '').trim();
  if (!raw) return { dateText: '-', sjText: '' };
  const [rawDate, rawSj] = raw.split('||');
  const dClean = (rawDate || '').trim();
  let dateText = dClean;
  if (dClean.length >= 10 && dClean[4] === '-' && dClean[7] === '-') {
    const m = parseInt(dClean.slice(5, 7), 10);
    const d = parseInt(dClean.slice(8, 10), 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      dateText = `${d} ${MONTH_SHORT_ID[m - 1]}`;
    }
  }
  const sjText = (rawSj || '').replace(/^KARGOCHN\s*/i, '').replace(/^SJ-?/i, '').trim();
  return { dateText, sjText };
}

export function formatIsoDateShortId(iso: string): string {
  const clean = extractIsoDateFromSlot(String(iso || '').trim()) || String(iso || '').trim();
  if (clean.length >= 10 && clean[4] === '-' && clean[7] === '-') {
    const y = clean.slice(0, 4);
    const m = parseInt(clean.slice(5, 7), 10);
    const d = parseInt(clean.slice(8, 10), 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${d} ${MONTH_SHORT_ID[m - 1]} ${y}`;
    }
  }
  return clean || '-';
}

/**
 * Membangun MatrixProductBlock[] deterministik dari array PenerimaanProduksiItem
 * agar bisa dipakai langsung oleh WA formatter, Email table HTML, maupun export Excel modern.
 * Selaras dengan logika ProduksiSpreadsheetView & 0-byte Supabase egress.
 */
export function buildMatrixBlocksFromProduksiItems(
  items: PenerimaanProduksiItem[],
  productCatalog: ProductItem[] = [],
  kategoriTab: 'CMT' | 'Kargo' = 'CMT'
): MatrixProductBlock[] {
  const isCMT = kategoriTab === 'CMT';
  const targetCategory = isCMT ? 'Lokal CMT' : 'Kargo';
  const standardSizeOrder = ['ALL SIZE', 'FREE SIZE', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL'];

  const filtered = (items || []).filter((it) => {
    const kat = String(it.kategori || '').trim().toLowerCase();
    if (isCMT) return kat.includes('cmt') || kat.includes('lokal') || !kat;
    return kat.includes('kargo');
  });

  if (filtered.length === 0) return [];

  const qtyNotaMap = getCachedProduksiQtyNotaMapSync();
  const auditRawMap = getRecountAuditMap();
  const auditNormMap: Record<string, any> = {};
  Object.keys(auditRawMap || {}).forEach((k) => {
    auditNormMap[normalizeProductCode(k)] = auditRawMap[k];
  });

  const codeMap = new Map<string, PenerimaanProduksiItem[]>();
  filtered.forEach((it) => {
    const code = normalizeProductCode(it.kode_produksi);
    if (!codeMap.has(code)) codeMap.set(code, []);
    codeMap.get(code)!.push(it);
  });

  const blocks: MatrixProductBlock[] = [];
  let rowNumber = 1;

  codeMap.forEach((cList, code) => {
    const firstItem = cList[0];
    const cleanCode = code.trim().toUpperCase();
    const photoUrl = cList.find((i) => i.foto_url && i.foto_url.trim())?.foto_url || '';

    let productName = '';
    const lookup = lookupProductBySku(cleanCode, productCatalog, firstItem?.nama_produk);
    if (lookup.found && lookup.nama_produk) {
      productName = lookup.nama_produk;
    } else if (firstItem?.nama_produk) {
      productName = firstItem.nama_produk;
    }

    let upVendor = '';
    if (firstItem) {
      if (isCMT) {
        upVendor = 'BIS';
      } else if (firstItem.keterangan && firstItem.keterangan.trim().toUpperCase().startsWith('UP:')) {
        upVendor = firstItem.keterangan.trim().substring(3).trim();
      }
    }

    const distinctDatangDates = Array.from(
      new Set(
        cList
          .filter((it) => {
            const isReturOnly =
              (it.no_surat_jalan && it.no_surat_jalan.toUpperCase().startsWith('RETUR-')) ||
              (it.keterangan && it.keterangan.includes('RETUR_CMT:')) ||
              (Number(it.qty_retur) > 0 && (!it.qty || Number(it.qty) === 0));
            return !isReturOnly && Boolean(it.tanggal_penerimaan);
          })
          .map((i) => i.tanggal_penerimaan)
          .filter(Boolean)
      )
    )
      .sort()
      .reverse();

    const sjMap = new Map<string, { no_surat_jalan: string; qty: number; tanggal: string }>();
    const dateToSjMap: Record<string, string[]> = {};

    cList.forEach((it) => {
      const sj = String(it.no_surat_jalan || '').trim().toUpperCase();
      const isReturOnly = sj.startsWith('RETUR-') || (it.keterangan && it.keterangan.includes('RETUR_CMT:'));
      if (sj && !isReturOnly) {
        if (!sjMap.has(sj)) {
          sjMap.set(sj, { no_surat_jalan: sj, qty: 0, tanggal: it.tanggal_penerimaan || '' });
        }
        sjMap.get(sj)!.qty += Number(it.qty) || 0;
        if (it.tanggal_penerimaan) {
          if (!dateToSjMap[it.tanggal_penerimaan]) dateToSjMap[it.tanggal_penerimaan] = [];
          if (!dateToSjMap[it.tanggal_penerimaan].includes(sj)) {
            dateToSjMap[it.tanggal_penerimaan].push(sj);
          }
        }
      }
    });

    const distinctSjs = Array.from(sjMap.values()).sort((a, b) => b.qty - a.qty);
    const distinctDatangSlots: string[] = [];
    distinctDatangDates.forEach((d) => {
      const sjsForDate = dateToSjMap[d] || [];
      if (sjsForDate.length > 0) {
        sjsForDate.forEach((sj) => distinctDatangSlots.push(`${d}||${sj}`));
      } else {
        distinctDatangSlots.push(d);
      }
    });

    const dateSlots: string[] = Array.from(
      { length: Math.max(10, distinctDatangSlots.length) },
      (_, i) => distinctDatangSlots[i] || ''
    );

    const distinctReturDates = Array.from(
      new Set(
        cList
          .map((i) => {
            if (i.tanggal_retur) return i.tanggal_retur;
            if (i.keterangan && i.keterangan.includes('RETUR_CMT:')) {
              const m = i.keterangan.match(/RETUR_CMT:\d+(?:@([\d-]+))?/);
              if (m && m[1]) return m[1];
            }
            if (i.no_surat_jalan && i.no_surat_jalan.toUpperCase().startsWith('RETUR-') && i.tanggal_penerimaan) {
              return i.tanggal_penerimaan;
            }
            return null;
          })
          .filter(Boolean) as string[]
      )
    )
      .sort()
      .reverse();

    const returDateSlots: string[] = Array.from(
      { length: Math.max(5, distinctReturDates.length) },
      (_, i) => distinctReturDates[i] || ''
    );

    const auditRec = auditNormMap[code];
    const colorMap = new Map<string, PenerimaanProduksiItem[]>();
    cList.forEach((it) => {
      const color = String(it.warna || 'DEFAULT').trim().toUpperCase();
      if (!colorMap.has(color)) colorMap.set(color, []);
      colorMap.get(color)!.push(it);
    });

    const colorGroups: MatrixColorGroup[] = [];
    let totalDatang = 0;
    let totalRetur = 0;

    colorMap.forEach((itemsByColor, color) => {
      const sizeMap = new Map<string, PenerimaanProduksiItem[]>();
      itemsByColor.forEach((it) => {
        const sz = String(it.size || 'ALL SIZE').trim().toUpperCase();
        if (!sizeMap.has(sz)) sizeMap.set(sz, []);
        sizeMap.get(sz)!.push(it);
      });

      const presentSizes = Array.from(sizeMap.keys()).sort((a, b) => {
        const idxA = standardSizeOrder.indexOf(a);
        const idxB = standardSizeOrder.indexOf(b);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return a.localeCompare(b);
      });

      let totalColorQty = 0;
      let totalColorRetur = 0;

      const sizes: MatrixSizeItem[] = presentSizes.map((sz) => {
        const sItems = sizeMap.get(sz) || [];
        const qtyByDate: Record<string, number> = {};
        const qtyReturByDate: Record<string, number> = {};
        let totalSizeQty = 0;
        let totalSizeRetur = 0;

        sItems.forEach((it) => {
          const isReturItem =
            (it.no_surat_jalan && it.no_surat_jalan.toUpperCase().startsWith('RETUR-')) ||
            (it.keterangan && it.keterangan.includes('RETUR_CMT:'));
          const d = (it.tanggal_penerimaan || '').trim();
          const sj = (it.no_surat_jalan || '').trim().toUpperCase();
          const q = Number(it.qty) || 0;
          if (!isReturItem && d && q > 0) {
            const slotKey = sj ? `${d}||${sj}` : d;
            qtyByDate[slotKey] = (qtyByDate[slotKey] || 0) + q;
            totalSizeQty += q;
          }

          let rDate = it.tanggal_retur;
          let rQty = Number(it.qty_retur) || 0;
          if (!rQty && it.keterangan && it.keterangan.includes('RETUR_CMT:')) {
            const m = it.keterangan.match(/RETUR_CMT:(\d+)(?:@([\d-]+))?/);
            if (m) {
              rQty = parseInt(m[1], 10) || 0;
              rDate = m[2] || it.tanggal_penerimaan;
            }
          } else if (!rQty && it.no_surat_jalan && it.no_surat_jalan.toUpperCase().startsWith('RETUR-')) {
            rQty = Number(it.qty) || 0;
            rDate = it.tanggal_retur || it.tanggal_penerimaan;
          }
          if (rDate && rQty > 0) {
            qtyReturByDate[rDate] = (qtyReturByDate[rDate] || 0) + rQty;
            totalSizeRetur += rQty;
          }
        });

        totalColorQty += totalSizeQty;
        totalColorRetur += totalSizeRetur;

        let rFisik: number | null = null;
        let rSelisih: number | null = null;
        let rRound: number | undefined;
        let rNotes: string | undefined;
        let rAuditor: string | undefined;
        let rUpdatedAt: string | undefined;

        for (const it of sItems) {
          if (it.recount_qty !== undefined && it.recount_qty !== null) {
            rFisik = Number(it.recount_qty);
            rSelisih =
              it.recount_selisih !== undefined && it.recount_selisih !== null
                ? Number(it.recount_selisih)
                : rFisik - totalSizeQty;
            rRound = it.recount_round;
            rNotes = it.recount_notes;
            rAuditor = it.recount_auditor;
            rUpdatedAt = it.recount_updated_at;
            break;
          }
        }

        if (rFisik === null && auditRec && Array.isArray(auditRec.variants)) {
          const v = auditRec.variants.find(
            (x: any) =>
              String(x.warna || 'DEFAULT').trim().toUpperCase() === color &&
              String(x.size || 'ALL SIZE').trim().toUpperCase() === sz
          );
          if (v && v.qty_fisik !== undefined && v.qty_fisik !== null) {
            rFisik = Number(v.qty_fisik) || 0;
            rSelisih = rFisik - totalSizeQty;
            rRound = auditRec.round;
            rNotes = auditRec.catatan || v.note || undefined;
            rAuditor = auditRec.auditor;
            rUpdatedAt = auditRec.updated_at || auditRec.tanggal_audit;
          }
        }

        const rStatus =
          rSelisih === null || rSelisih === undefined
            ? undefined
            : rSelisih === 0
              ? 'MATCH'
              : rSelisih < 0
                ? 'KURANG'
                : 'LEBIH';

        const rLog =
          rFisik !== null
            ? formatRecountLogEntry({
                round: rRound,
                updatedAt: rUpdatedAt,
                arrivalDates: distinctDatangDates,
                auditor: rAuditor,
                notes: rNotes,
              })
            : undefined;

        return {
          id: sItems[0]?.id,
          size: sz,
          qtyByDate,
          qtyReturByDate,
          totalSizeQty,
          totalSizeRetur,
          recountFisik: rFisik,
          recountQty: rFisik,
          recountSelisih: rSelisih,
          recountStatus: rStatus,
          recountRound: rRound,
          recountNotes: rNotes,
          recountAuditor: rAuditor,
          recountUpdatedAt: rUpdatedAt,
          recountLog: rLog,
        };
      });

      totalDatang += totalColorQty;
      totalRetur += totalColorRetur;
      colorGroups.push({
        color,
        sizes,
        totalColorQty,
        totalColorRetur,
      });
    });

    const totalNet = Math.max(0, totalDatang - (isCMT ? totalRetur : 0));

    let blockRecountFisik: number | null = null;
    let blockRecountSelisih: number | null = null;
    let blockHasRecount = false;
    let blockHasDiff = false;

    colorGroups.forEach((cg) => {
      cg.sizes.forEach((sz) => {
        if (sz.recountFisik !== null && sz.recountFisik !== undefined) {
          blockHasRecount = true;
          blockRecountFisik = (blockRecountFisik || 0) + sz.recountFisik;
          if (sz.recountSelisih !== null && sz.recountSelisih !== undefined) {
            blockRecountSelisih = (blockRecountSelisih || 0) + sz.recountSelisih;
            if (sz.recountSelisih !== 0) blockHasDiff = true;
          }
        }
      });
    });

    const cleanNotesList: string[] = [];
    cList.forEach((i) => {
      let note = String(i.keterangan || (i as any).catatan || '').trim();
      if (!note) return;
      note = note
        .replace(/RETUR_CMT:\d+(@[\d-]+)?/g, '')
        .replace(/\|\s*UP:[^|]*/g, '')
        .replace(/^UP:\s*.+$/i, '')
        .replace(/\|\s*\|/g, '|')
        .replace(/^\|+|\|+$/g, '')
        .trim();
      if (note && !cleanNotesList.includes(note)) cleanNotesList.push(note);
    });
    const catatan = cleanNotesList.join(' | ') || '';

    const notaRec = qtyNotaMap[code];
    const itemNotaFallback = cList.find((i) => i.qty_nota !== undefined && i.qty_nota !== null)?.qty_nota ?? null;
    const resolvedQtyNota =
      notaRec && notaRec.qty_nota !== null && notaRec.qty_nota !== undefined
        ? Number(notaRec.qty_nota)
        : itemNotaFallback !== null
          ? Number(itemNotaFallback)
          : null;
    const effectiveFisik =
      blockHasRecount && blockRecountFisik !== null ? blockRecountFisik : totalNet;
    const selisihNota = resolvedQtyNota !== null ? effectiveFisik - resolvedQtyNota : null;

    blocks.push({
      id: code,
      rowNumber: rowNumber++,
      code,
      productName,
      upVendor,
      kategori: targetCategory,
      photoUrl,
      catatan,
      distinctSjs,
      dateToSjMap,
      colorGroups,
      dateSlots,
      returDateSlots,
      totalDatang,
      totalRetur,
      totalNet,
      qtyNota: resolvedQtyNota,
      selisihNota,
      totalRecountFisik: blockRecountFisik,
      totalRecountSelisih: blockRecountSelisih,
      hasRecount: blockHasRecount,
      hasDiff: blockHasDiff,
      kg: Math.round(totalNet * 0.28 * 10) / 10,
      ongkirPerKg: 0,
      totalOngkir: 0,
      ongkirPerPcs: 0,
    });
  });

  return sortMatrixBlocksNewestFirst(blocks);
}

export interface ProduksiShareMeta {
  kategoriTab: 'CMT' | 'Kargo';
  scopeLabel: string;
  tanggalLabel: string;
  sjList: string[];
  extraNote?: string;
  actorName?: string;
}

/**
 * Format pesan WhatsApp natural berbahasa Indonesia, ringkas, dan mudah dibaca di HP.
 */
export function buildProduksiWaMessage(
  blocks: MatrixProductBlock[],
  meta: ProduksiShareMeta
): string {
  const katLabel = meta.kategoriTab === 'Kargo' ? 'Kargo' : 'Lokal CMT';
  const totalDatang = blocks.reduce((s, b) => s + (Number(b.totalDatang) || 0), 0);
  const totalRetur = blocks.reduce((s, b) => s + (Number(b.totalRetur) || 0), 0);
  const totalNet = blocks.reduce((s, b) => s + (Number(b.totalNet) || 0), 0);
  const sjText =
    meta.sjList.length > 0
      ? meta.sjList.slice(0, 5).join(', ') + (meta.sjList.length > 5 ? ` (+${meta.sjList.length - 5} SJ lainnya)` : '')
      : '-';

  const lines: string[] = [
    `*DATA PENERIMAAN ${katLabel.toUpperCase()}*`,
    `Tanggal: ${meta.tanggalLabel || '-'}`,
    `No. Surat Jalan: ${sjText}`,
    `Ringkasan: ${blocks.length} kode | ${totalDatang.toLocaleString('id-ID')} pcs`,
  ];
  if (meta.kategoriTab === 'CMT' && totalRetur > 0) {
    lines.push(
      `Retur CMT: ${totalRetur.toLocaleString('id-ID')} pcs | Total Net: ${totalNet.toLocaleString('id-ID')} pcs`
    );
  }
  lines.push('');

  blocks.forEach((b, idx) => {
    const titleParts = [`${idx + 1}. *${b.code}*`];
    if (b.productName) titleParts.push(`— ${b.productName}`);
    if (b.upVendor && b.upVendor !== 'BIS') titleParts.push(`(${b.upVendor})`);
    const retNote =
      meta.kategoriTab === 'CMT' && (b.totalRetur || 0) > 0
        ? ` | Retur ${b.totalRetur} | Net ${b.totalNet} pcs`
        : '';
    lines.push(`${titleParts.join(' ')} — *${b.totalDatang.toLocaleString('id-ID')} pcs*${retNote}`);

    b.colorGroups.forEach((cg) => {
      const sizeStr = cg.sizes
        .filter((sz) => sz.totalSizeQty > 0)
        .map((sz) => `${sz.size}(${sz.totalSizeQty})`)
        .join(', ');
      if (sizeStr) {
        lines.push(`   • ${cg.color}: ${sizeStr} = ${cg.totalColorQty} pcs`);
      }
    });

    if (b.catatan) {
      lines.push(`   Catatan: ${b.catatan}`);
    }
  });

  if (meta.extraNote && meta.extraNote.trim()) {
    lines.push('');
    lines.push(`*Catatan Tambahan:* ${meta.extraNote.trim()}`);
  }

  return lines.join('\n').trim();
}

/**
 * Format baku Email HTML (bebas AI slop) lengkap dengan tabel spreadsheet di badan email + lampiran .xlsx.
 */
export function buildProduksiEmailPayload(
  blocks: MatrixProductBlock[],
  meta: ProduksiShareMeta,
  settings: ProduksiShareSettings
): {
  subject: string;
  htmlBody: string;
  emailHtmlBody: string;
  inlineImageUrls: Record<string, string>;
  excelFileName: string;
} {
  const katLabel = meta.kategoriTab === 'Kargo' ? 'Kargo' : 'Lokal CMT';
  const isCMT = meta.kategoriTab === 'CMT';

  const grandDatang = blocks.reduce((s, b) => s + (Number(b.totalDatang) || 0), 0);
  const grandRetur = blocks.reduce((s, b) => s + (Number(b.totalRetur) || 0), 0);
  const grandNet = blocks.reduce((s, b) => s + (Number(b.totalNet) || 0), 0);
  const showReturCol = isCMT && grandRetur > 0;

  // Kumpulkan kolom tanggal kedatangan aktif agar tidak menampilkan kolom kosong berlebihan di email
  const activeSlotSet = new Set<string>();
  blocks.forEach((b) => {
    b.dateSlots.forEach((s) => {
      if (s && s.trim()) activeSlotSet.add(s.trim());
    });
  });
  const activeSlots = Array.from(activeSlotSet).sort((a, b) => b.localeCompare(a)).slice(0, 12);

  const primarySj = meta.sjList[0] || '';
  const dateTokenForFile =
    (meta.tanggalLabel || new Date().toISOString().slice(0, 10)).replace(/[^a-zA-Z0-9_-]+/g, '_');
  const sjTokenForFile = primarySj
    ? meta.sjList.length === 1
      ? primarySj.replace(/[^a-zA-Z0-9_-]+/g, '_')
      : `${primarySj.replace(/[^a-zA-Z0-9_-]+/g, '_')}_dan_${meta.sjList.length - 1}_SJ`
    : dateTokenForFile;

  const subject = primarySj && meta.sjList.length <= 2
    ? `Data Penerimaan ${katLabel} — ${meta.sjList.join(', ')} (${meta.tanggalLabel || '-'})`
    : `Data Penerimaan ${katLabel} — ${meta.scopeLabel || meta.tanggalLabel || 'Rekap Produksi'}`;

  const excelFileName = `Penerimaan_${katLabel.replace(/\s+/g, '_')}_${sjTokenForFile}.xlsx`;

  const sjDisplay =
    meta.sjList.length > 0
      ? meta.sjList.slice(0, 6).join(', ') + (meta.sjList.length > 6 ? ` (+${meta.sjList.length - 6} SJ lainnya)` : '')
      : '-';

  // Build HTML rows dengan rowSpan selaras Spreadsheet View + foto produk inline (CID)
  const bodyRowsHtml: string[] = [];
  const inlineImageUrls: Record<string, string> = {};
  blocks.forEach((b, blockIdx) => {
    const rowItems: Array<{ color: string; isFirstOfColor: boolean; colorRowSpan: number; sz: MatrixSizeItem }> = [];
    b.colorGroups.forEach((cg) => {
      const validSizes = cg.sizes.filter((s) => s.totalSizeQty > 0 || (s.totalSizeRetur || 0) > 0);
      const list = validSizes.length > 0 ? validSizes : cg.sizes.slice(0, 1);
      list.forEach((sz, sIdx) => {
        rowItems.push({
          color: cg.color,
          isFirstOfColor: sIdx === 0,
          colorRowSpan: list.length,
          sz,
        });
      });
    });

    if (rowItems.length === 0) return;
    const totalRows = rowItems.length;
    const rowBg = blockIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
    const directPhotoUrl = normalizeProduksiPhotoUrl(b.photoUrl, 240);
    let photoCellHtml = '<span style="color:#94a3b8;font-size:10px;">-</span>';
    if (directPhotoUrl) {
      const cid = `prod_img_${blockIdx}`;
      inlineImageUrls[cid] = directPhotoUrl;
      photoCellHtml = `<img src="cid:${cid}" alt="${escapeHtml(b.code)}" width="64" height="64" style="display:block;width:64px;height:64px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;margin:0 auto;" />`;
    }

    rowItems.forEach((item, rIdx) => {
      const borderTop = rIdx === 0 ? '2px solid #94a3b8' : '1px solid #cbd5e1';
      let tr = `<tr style="background:${rowBg};">`;

      if (rIdx === 0) {
        tr += `<td rowspan="${totalRows}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:6px 8px;text-align:center;vertical-align:middle;font-weight:700;color:#334155;">${blockIdx + 1}</td>`;
        tr += `<td rowspan="${totalRows}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:4px 6px;text-align:center;vertical-align:middle;width:76px;">${photoCellHtml}</td>`;
        tr += `<td rowspan="${totalRows}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:6px 8px;vertical-align:top;color:#0f172a;">
          <div style="font-family:monospace;font-weight:800;font-size:12px;">${escapeHtml(b.code)}</div>
          ${b.productName ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(b.productName)}</div>` : ''}
        </td>`;
        tr += `<td rowspan="${totalRows}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:6px 8px;text-align:center;vertical-align:middle;font-size:11px;color:#334155;">${escapeHtml(b.upVendor || '-')}</td>`;
      }

      if (item.isFirstOfColor) {
        tr += `<td rowspan="${item.colorRowSpan}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:6px 8px;vertical-align:middle;font-weight:700;color:#1e293b;">${escapeHtml(item.color)}</td>`;
      }

      tr += `<td style="border:${borderTop};border-right:1px solid #cbd5e1;padding:5px 8px;text-align:center;font-weight:600;color:#334155;">${escapeHtml(item.sz.size)}</td>`;

      activeSlots.forEach((slot) => {
        const val = Number(item.sz.qtyByDate?.[slot] || 0);
        tr += `<td style="border:${borderTop};border-right:1px solid #cbd5e1;padding:5px 7px;text-align:center;color:${val > 0 ? '#0f172a' : '#94a3b8'};font-weight:${val > 0 ? '600' : '400'};">${val > 0 ? val.toLocaleString('id-ID') : '-'}</td>`;
      });

      tr += `<td style="border:${borderTop};border-right:1px solid #cbd5e1;padding:5px 8px;text-align:center;font-weight:700;color:#0f172a;background:#fffbeb;">${item.sz.totalSizeQty.toLocaleString('id-ID')}</td>`;

      if (rIdx === 0) {
        tr += `<td rowspan="${totalRows}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:6px 8px;text-align:center;vertical-align:middle;font-weight:800;font-size:13px;color:#1e293b;background:#fef3c7;">${b.totalDatang.toLocaleString('id-ID')}</td>`;
        if (showReturCol) {
          tr += `<td rowspan="${totalRows}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:6px 8px;text-align:center;vertical-align:middle;font-weight:700;color:#be123c;background:#fff1f2;">${(b.totalRetur || 0) > 0 ? (b.totalRetur || 0).toLocaleString('id-ID') : '-'}</td>`;
          tr += `<td rowspan="${totalRows}" style="border:${borderTop};border-right:1px solid #cbd5e1;padding:6px 8px;text-align:center;vertical-align:middle;font-weight:800;color:#166534;background:#f0fdf4;">${b.totalNet.toLocaleString('id-ID')}</td>`;
        }
        tr += `<td rowspan="${totalRows}" style="border:${borderTop};padding:6px 8px;vertical-align:middle;font-size:11px;color:#475569;">${escapeHtml(b.catatan || '-')}</td>`;
      }

      tr += '</tr>';
      bodyRowsHtml.push(tr);
    });
  });

  const slotHeadersHtml = activeSlots
    .map((slot) => {
      const { dateText, sjText } = formatSlotShortLabel(slot);
      return `<th style="border:1px solid #cbd5e1;padding:6px 7px;text-align:center;background:#fce8e6;color:#1e293b;font-size:10.5px;white-space:nowrap;">${escapeHtml(dateText)}${sjText ? `<div style="font-size:9px;font-weight:500;color:#64748b;">(${escapeHtml(sjText)})</div>` : ''}</th>`;
    })
    .join('');

  const slotTotalsHtml = activeSlots
    .map((slot) => {
      const sum = blocks.reduce(
        (acc, b) =>
          acc +
          b.colorGroups.reduce(
            (ac2, cg) => ac2 + cg.sizes.reduce((ac3, sz) => ac3 + Number(sz.qtyByDate?.[slot] || 0), 0),
            0
          ),
        0
      );
      return `<td style="border:1px solid #94a3b8;padding:7px;text-align:center;font-weight:700;color:#0f172a;">${sum > 0 ? sum.toLocaleString('id-ID') : '-'}</td>`;
    })
    .join('');

  const extraNoteBlock =
    meta.extraNote && meta.extraNote.trim()
      ? `<div style="margin:12px 0;padding:10px 12px;border-left:4px solid #4f46e5;background:#eef2ff;color:#1e1b4b;font-size:12px;">
          <strong>Catatan Tambahan:</strong><br/>${escapeHtml(meta.extraNote.trim()).replace(/\n/g, '<br/>')}
        </div>`
      : '';

  const rawHtmlBody = `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:960px;margin:0 auto;padding:16px;background:#ffffff;">
    <div style="border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;">
      <div style="font-size:16px;font-weight:800;color:#0f172a;">Laporan Data Penerimaan Barang Produksi (${escapeHtml(katLabel)})</div>
      <div style="font-size:12px;color:#475569;margin-top:4px;">Berikut rincian penerimaan barang produksi yang dicatat melalui WMS Chocochips.</div>
    </div>

    <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;">
      <tr>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;width:25%;">
          <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Kategori</div>
          <div style="font-weight:800;color:#0f172a;margin-top:2px;">${escapeHtml(katLabel)}</div>
        </td>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;width:25%;">
          <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Tanggal Terima</div>
          <div style="font-weight:800;color:#0f172a;margin-top:2px;">${escapeHtml(meta.tanggalLabel || '-')}</div>
        </td>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;width:25%;">
          <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">No. Surat Jalan</div>
          <div style="font-weight:800;color:#0f172a;margin-top:2px;font-family:monospace;">${escapeHtml(sjDisplay)}</div>
        </td>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;width:25%;">
          <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Total Kedatangan</div>
          <div style="font-weight:800;color:#1e40af;margin-top:2px;">${blocks.length} Kode · ${grandDatang.toLocaleString('id-ID')} pcs</div>
        </td>
      </tr>
    </table>

    ${extraNoteBlock}

    <div style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;font-size:11.5px;border:1px solid #94a3b8;">
        <thead>
          <tr>
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#e2e8f0;color:#0f172a;">No</th>
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#e2e8f0;color:#0f172a;">Foto</th>
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:left;background:#e2e8f0;color:#0f172a;">Kode &amp; Produk</th>
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#e2e8f0;color:#0f172a;">UP</th>
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:left;background:#e2e8f0;color:#0f172a;">Warna</th>
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#e2e8f0;color:#0f172a;">Size</th>
            ${slotHeadersHtml}
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#fef3c7;color:#0f172a;">Qty Size</th>
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#fde68a;color:#0f172a;">Total Kode</th>
            ${showReturCol ? '<th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#ffe4e6;color:#9f1239;">Retur</th><th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:center;background:#dcfce7;color:#166534;">Total Net</th>' : ''}
            <th style="border:1px solid #cbd5e1;padding:7px 8px;text-align:left;background:#e2e8f0;color:#0f172a;">Catatan</th>
          </tr>
        </thead>
        <tbody>
          ${bodyRowsHtml.join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9;">
            <td colspan="6" style="border:1px solid #94a3b8;padding:7px 10px;text-align:right;font-weight:800;color:#0f172a;">TOTAL KESELURUHAN (${blocks.length} Kode)</td>
            ${slotTotalsHtml}
            <td style="border:1px solid #94a3b8;padding:7px 8px;text-align:center;font-weight:800;color:#0f172a;">${grandDatang.toLocaleString('id-ID')}</td>
            <td style="border:1px solid #94a3b8;padding:7px 8px;text-align:center;font-weight:800;color:#0f172a;background:#fde68a;">${grandDatang.toLocaleString('id-ID')} pcs</td>
            ${showReturCol ? `<td style="border:1px solid #94a3b8;padding:7px 8px;text-align:center;font-weight:800;color:#be123c;background:#ffe4e6;">${grandRetur.toLocaleString('id-ID')}</td><td style="border:1px solid #94a3b8;padding:7px 8px;text-align:center;font-weight:800;color:#166534;background:#dcfce7;">${grandNet.toLocaleString('id-ID')} pcs</td>` : ''}
            <td style="border:1px solid #94a3b8;padding:7px 8px;"></td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div style="margin-top:14px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:11.5px;color:#475569;">
      <div>File Excel format spreadsheet terlampir: <strong>${escapeHtml(excelFileName)}</strong></div>
      <div style="margin-top:6px;">
        Hormat kami,<br/>
        <strong>${escapeHtml(settings.email_signature || DEFAULT_PRODUKSI_SHARE_SETTINGS.email_signature)}</strong>
        ${meta.actorName ? ` · Dikirim oleh ${escapeHtml(meta.actorName)}` : ''}
      </div>
    </div>
  </div>`;

  const emailHtmlBody = rawHtmlBody;
  const htmlBody = Object.entries(inlineImageUrls).reduce(
    (acc, [cid, url]) => acc.split(`cid:${cid}`).join(url),
    rawHtmlBody
  );

  return { subject, htmlBody, emailHtmlBody, inlineImageUrls, excelFileName };
}

export async function sendProduksiShareViaFonnte(
  targets: string[],
  message: string
): Promise<{
  successCount: number;
  failCount: number;
  results: Array<{ target: string; success: boolean; message: string }>;
}> {
  const cleanMsg = String(message || '').trim();
  const list = targets.map((t) => normalizeWhatsAppNumber(t) || t.trim()).filter(Boolean);
  const results: Array<{ target: string; success: boolean; message: string }> = [];

  for (const target of list) {
    const res = await sendFonnteMessage(target, cleanMsg);
    results.push({ target, success: res.success, message: res.message });
  }

  return {
    successCount: results.filter((r) => r.success).length,
    failCount: results.filter((r) => !r.success).length,
    results,
  };
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode.apply(null, Array.from(sub)));
  }
  return btoa(parts.join(''));
}

export async function sendProduksiShareViaGasEmail(params: {
  blocks: MatrixProductBlock[];
  meta: ProduksiShareMeta;
  to: string[];
  cc: string[];
  subject: string;
  htmlBody: string;
  emailHtmlBody?: string;
  inlineImageUrls?: Record<string, string>;
  excelFileName: string;
  attachExcel: boolean;
  includeImages: boolean;
  settings: ProduksiShareSettings;
  onProgress?: (msg: string) => void;
}): Promise<{ success: boolean; message: string }> {
  const toList = params.to.filter((e) => e.includes('@'));
  const ccList = params.cc.filter((e) => e.includes('@'));
  if (toList.length === 0) {
    return { success: false, message: 'Masukkan minimal 1 alamat email tujuan (Kepada).' };
  }

  const endpoint = (params.settings.gas_email_url || DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL).trim();
  if (!endpoint) {
    return { success: false, message: 'URL Web App GAS Email belum dikonfigurasi.' };
  }

  const attachments: Array<{ fileName: string; mimeType: string; base64: string }> = [];
  if (params.attachExcel && params.blocks.length > 0) {
    params.onProgress?.('Membuat file Excel lampiran (.xlsx)...');
    let buf = await buildProduksiModernExcelBuffer(
      params.blocks,
      params.meta.kategoriTab,
      params.onProgress,
      { includeImages: params.includeImages }
    );
    let b64 = arrayBufferToBase64(buf);

    if (params.includeImages && b64.length > MAX_EMAIL_ATTACHMENT_BASE64_BYTES) {
      params.onProgress?.('Ukuran lampiran dengan foto terlalu besar, membuat versi ringan tanpa foto...');
      buf = await buildProduksiModernExcelBuffer(
        params.blocks,
        params.meta.kategoriTab,
        params.onProgress,
        { includeImages: false }
      );
      b64 = arrayBufferToBase64(buf);
    }

    if (b64.length > MAX_EMAIL_ATTACHMENT_BASE64_BYTES) {
      return {
        success: false,
        message: 'Ukuran file Excel terlalu besar untuk dikirim via email. Perkecil pilihan Surat Jalan/Tanggal.',
      };
    }

    attachments.push({
      fileName: params.excelFileName,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: b64,
    });
  }

  params.onProgress?.('Mengirim email melalui Google Apps Script...');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'sendEmail',
      to: toList.join(','),
      cc: ccList.join(','),
      subject: params.subject,
      htmlBody: params.emailHtmlBody || params.htmlBody,
      inlineImageUrls: params.inlineImageUrls || {},
      fromName: params.settings.email_from_name || DEFAULT_PRODUKSI_SHARE_SETTINGS.email_from_name,
      attachments,
    }),
  });

  if (!res.ok) {
    return { success: false, message: `HTTP ${res.status} dari server GAS Email` };
  }

  const json = await res.json().catch(() => null);
  if (json && json.success === false) {
    return { success: false, message: json.error || 'Gagal mengirim email via GAS' };
  }

  const attCount = typeof json?.attachmentCount === 'number' ? json.attachmentCount : attachments.length;
  const imgCount =
    typeof json?.inlineImageCount === 'number'
      ? json.inlineImageCount
      : Object.keys(params.inlineImageUrls || {}).length;
  const suffix = [
    attCount > 0 ? `${attCount} file Excel terlampir` : '',
    imgCount > 0 ? `${imgCount} foto produk` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return {
    success: true,
    message:
      json?.message ||
      `Email terkirim ke ${toList.length} penerima${ccList.length ? ` (CC: ${ccList.length})` : ''}${suffix ? ` (${suffix})` : ''}`,
  };
}
