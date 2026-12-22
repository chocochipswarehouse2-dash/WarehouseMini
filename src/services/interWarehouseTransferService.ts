import QRCode from 'qrcode';
import {
  createPickingSuratJalanSupabase,
  getSystemDocs,
  saveSystemDoc,
} from './supabase';
import { resolveProductName } from '../utils/sortUtils';
import { formatOperatorWithPersonName } from '../utils/userResolver';
import type { PickingListItem } from '../types';
import type { InterWarehouseDirection } from './rackCapacityService';

export const TRANSFER_META_DOC_ID = 'rack_replenish_transfer_meta_v1';
const LOCAL_META_KEY = 'wms_rack_transfer_meta_cache_v1';
const META_SWR_MS = 60_000;
const MAX_SAVED_DOCS = 120;

export interface TransferRouteItemMeta {
  sku: string;
  nama_produk: string;
  size: string;
  fromLokasi: string;
  toLokasi: string;
  qty: number;
  reason?: string;
}

export interface TransferPickingMetaRecord {
  no_sj: string;
  invoice_picking: string;
  direction: InterWarehouseDirection | 'RELOCATION';
  fromBuildingName: string;
  toBuildingName: string;
  title: string;
  createdBy: string;
  createdAt: string;
  note?: string;
  items: TransferRouteItemMeta[];
}

type TransferMetaStore = Record<string, TransferPickingMetaRecord>;

let memoryMetaStore: TransferMetaStore | null = null;
let memoryMetaFetchedAt = 0;
let inflightMetaPromise: Promise<TransferMetaStore> | null = null;

export function isAreaOnlyTransferDirection(
  direction?: InterWarehouseDirection | 'RELOCATION' | null
): boolean {
  return direction !== 'RELOCATION';
}

export function isInterWarehouseOrRackTransferSj(noSj?: string | null): boolean {
  const clean = String(noSj || '').trim().toUpperCase();
  return /^(RPL|RP2|TRK|TK2|RLK)-/.test(clean);
}

export function isInterWarehouseOrRackTransferTujuan(tujuan?: string | null): boolean {
  const tj = String(tujuan || '').trim().toUpperCase();
  return (
    tj.includes('REPLENISH') ||
    tj.includes('TARIK WH') ||
    tj.includes('TARIK RAK') ||
    tj.includes('RELOKASI RAK')
  );
}

export function getTransferDirectionBadge(
  noSj?: string | null,
  meta?: TransferPickingMetaRecord | null
): { label: string; shortLabel: string; colorCls: string } | null {
  const clean = String(noSj || '').trim().toUpperCase();
  if (meta?.direction === 'REPLENISH_TO_MAIN' || clean.startsWith('RPL-')) {
    return {
      label: meta ? `Replenish: ${meta.fromBuildingName} → ${meta.toBuildingName}` : 'Replenish WH 2 → WH 1',
      shortLabel: 'Replenish WH 1',
      colorCls:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (meta?.direction === 'REPLENISH_KOLI_TO_WH2' || clean.startsWith('RP2-')) {
    return {
      label: meta ? `Replenish: ${meta.fromBuildingName} → ${meta.toBuildingName}` : 'Replenish Koli → WH 2',
      shortLabel: 'Replenish WH 2',
      colorCls:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (meta?.direction === 'PULL_WH2_TO_KOLI' || clean.startsWith('TK2-')) {
    return {
      label: meta ? `Tarik: ${meta.fromBuildingName} → ${meta.toBuildingName}` : 'Tarik WH 2 → Koli',
      shortLabel: 'WH 2 → Koli',
      colorCls:
        'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    };
  }
  if (meta?.direction === 'PULL_FROM_MAIN' || clean.startsWith('TRK-')) {
    return {
      label: meta ? `Tarik: ${meta.fromBuildingName} → ${meta.toBuildingName}` : 'Tarik WH 1 → WH 2',
      shortLabel: 'Tarik WH 2',
      colorCls:
        'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    };
  }
  if (meta?.direction === 'RELOCATION' || clean.startsWith('RLK-')) {
    return {
      label: 'Relokasi & Penataan Rak',
      shortLabel: 'Relokasi Rak',
      colorCls:
        'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    };
  }
  return null;
}

export function generateTransferSjCode(
  direction: InterWarehouseDirection | 'RELOCATION'
): string {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const yy = String(wib.getUTCFullYear()).slice(2);
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const prefix =
    direction === 'REPLENISH_TO_MAIN'
      ? 'RPL'
      : direction === 'REPLENISH_KOLI_TO_WH2'
      ? 'RP2'
      : direction === 'PULL_FROM_MAIN'
      ? 'TRK'
      : direction === 'PULL_WH2_TO_KOLI'
      ? 'TK2'
      : 'RLK';
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
  return `${prefix}-${yy}${mm}${dd}-${rand}`;
}

function readLocalMetaStore(): TransferMetaStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as TransferMetaStore) : {};
  } catch {
    return {};
  }
}

function writeLocalMetaStore(store: TransferMetaStore): void {
  memoryMetaStore = store;
  memoryMetaFetchedAt = Date.now();
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_META_KEY, JSON.stringify(store));
  } catch {}
}

function pruneMetaStore(store: TransferMetaStore): TransferMetaStore {
  const entries = Object.entries(store);
  if (entries.length <= MAX_SAVED_DOCS) return store;
  entries.sort((a, b) => (b[1].createdAt || '').localeCompare(a[1].createdAt || ''));
  const kept: TransferMetaStore = {};
  for (const [k, v] of entries.slice(0, MAX_SAVED_DOCS)) {
    kept[k] = v;
  }
  return kept;
}

export async function fetchTransferMetaStore(force = false): Promise<TransferMetaStore> {
  if (!force && memoryMetaStore && Date.now() - memoryMetaFetchedAt < META_SWR_MS) {
    return memoryMetaStore;
  }
  if (!force && inflightMetaPromise) {
    return inflightMetaPromise;
  }
  const run = (async (): Promise<TransferMetaStore> => {
    const local = readLocalMetaStore();
    try {
      const docs = await getSystemDocs(TRANSFER_META_DOC_ID);
      const doc = docs.find((d) => d.section_id === TRANSFER_META_DOC_ID);
      if (doc && doc.content) {
        const parsed = JSON.parse(doc.content);
        if (parsed && typeof parsed === 'object') {
          const merged = pruneMetaStore({ ...local, ...(parsed as TransferMetaStore) });
          writeLocalMetaStore(merged);
          return merged;
        }
      }
      memoryMetaStore = local;
      memoryMetaFetchedAt = Date.now();
      return local;
    } catch {
      memoryMetaStore = local;
      memoryMetaFetchedAt = Date.now();
      return local;
    } finally {
      inflightMetaPromise = null;
    }
  })();
  inflightMetaPromise = run;
  return run;
}

export async function fetchTransferMetaForSjs(
  noSjs: string[]
): Promise<Map<string, TransferPickingMetaRecord>> {
  const targetSjs = Array.from(
    new Set(
      (noSjs || [])
        .map((s) => String(s || '').trim().toUpperCase())
        .filter((s) => isInterWarehouseOrRackTransferSj(s))
    )
  );
  const out = new Map<string, TransferPickingMetaRecord>();
  if (targetSjs.length === 0) return out;

  const store = await fetchTransferMetaStore(false);
  for (const sj of targetSjs) {
    if (store[sj]) out.set(sj, store[sj]);
  }
  return out;
}

async function saveTransferMetaRecord(record: TransferPickingMetaRecord): Promise<void> {
  const key = record.no_sj.trim().toUpperCase();
  const baseStore = await fetchTransferMetaStore(false).catch(() => readLocalMetaStore());
  const next = pruneMetaStore({
    ...baseStore,
    [key]: record,
  });
  writeLocalMetaStore(next);
  try {
    await saveSystemDoc({
      section_id: TRANSFER_META_DOC_ID,
      content: JSON.stringify(next),
      updated_by: record.createdBy || 'Operator',
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[TransferMeta] Gagal simpan metadata rute ke cloud (tetap tersimpan lokal):', err);
  }
}

export async function createInterWarehousePickingTaskAndMeta(params: {
  direction: InterWarehouseDirection | 'RELOCATION';
  fromBuildingName: string;
  toBuildingName: string;
  items: TransferRouteItemMeta[];
  createdBy: string;
  note?: string;
  existingNoSj?: string;
}): Promise<{
  noSj: string;
  invoicePicking: string;
  createdItems: PickingListItem[];
  metaRecord: TransferPickingMetaRecord;
}> {
  const validItems = (params.items || []).filter(
    (it) => it.sku && Number(it.qty) > 0 && it.fromLokasi
  );
  if (validItems.length === 0) {
    throw new Error('Tidak ada produk yang dipilih untuk dibuatkan Tugas Picking.');
  }

  const noSj = (params.existingNoSj || generateTransferSjCode(params.direction))
    .trim()
    .toUpperCase();

  const areaOnly = isAreaOnlyTransferDirection(params.direction);
  const title = areaOnly
    ? `${params.fromBuildingName} to ${params.toBuildingName}`
    : `Relokasi & Refill Rak`;

  // Aggregate by (sku, fromLokasi) ONLY if duplicate exact source+sku exists;
  // picking_list.lokasi stores exact source rack so scanner #OUT stays 100% accurate.
  const pickingRows = validItems.map((it) => ({
    sku: it.sku.trim().toUpperCase(),
    nama_produk: resolveProductName(it.sku, it.nama_produk) || it.nama_produk || it.sku,
    size: it.size && it.size !== '-' ? it.size : '-',
    lokasi: it.fromLokasi.trim().toUpperCase(),
    qty_req: Math.max(1, Math.round(Number(it.qty) || 1)),
  }));

  const created = await createPickingSuratJalanSupabase(noSj, title, pickingRows);
  const invoicePicking = String(created.invoice_picking || '').trim().toUpperCase();

  const metaRecord: TransferPickingMetaRecord = {
    no_sj: noSj,
    invoice_picking: invoicePicking,
    direction: params.direction,
    fromBuildingName: params.fromBuildingName,
    toBuildingName: params.toBuildingName,
    title,
    createdBy: params.createdBy || 'Operator',
    createdAt: new Date().toISOString(),
    note: params.note,
    items: validItems.map((it) => ({
      ...it,
      sku: it.sku.trim().toUpperCase(),
      fromLokasi: it.fromLokasi.trim().toUpperCase(),
      toLokasi: areaOnly ? '' : it.toLokasi.trim().toUpperCase(),
      size: it.size && it.size !== '-' ? it.size : '-',
      qty: Math.max(1, Math.round(Number(it.qty) || 1)),
    })),
  };

  await saveTransferMetaRecord(metaRecord);

  return {
    noSj,
    invoicePicking,
    createdItems: created.createdItems,
    metaRecord,
  };
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface GroupedTransferRoute {
  routeKey: string;
  fromLokasi: string;
  toLokasi: string;
  items: TransferRouteItemMeta[];
  totalPcs: number;
}

export function groupTransferItemsByRoute(
  items: TransferRouteItemMeta[],
  groupBySourceOnly = false
): GroupedTransferRoute[] {
  const map = new Map<string, GroupedTransferRoute>();
  for (const it of items || []) {
    const from = (it.fromLokasi || '-').trim().toUpperCase();
    const to = groupBySourceOnly ? '' : (it.toLokasi || '-').trim().toUpperCase();
    const key = groupBySourceOnly ? from : `${from}::${to}`;
    let grp = map.get(key);
    if (!grp) {
      grp = { routeKey: key, fromLokasi: from, toLokasi: to, items: [], totalPcs: 0 };
      map.set(key, grp);
    }
    grp.items.push(it);
    grp.totalPcs += Math.max(0, Number(it.qty) || 0);
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      a.fromLokasi.localeCompare(b.fromLokasi, undefined, { numeric: true }) ||
      (groupBySourceOnly
        ? 0
        : a.toLokasi.localeCompare(b.toLokasi, undefined, { numeric: true }))
  );
}

export function buildTransferWhatsAppMessage(record: TransferPickingMetaRecord): string {
  const areaOnly = isAreaOnlyTransferDirection(record.direction);
  const routes = groupTransferItemsByRoute(record.items, areaOnly);
  const totalPcs = record.items.reduce((s, i) => s + (Number(i.qty) || 0), 0);
  const uniqueSkus = new Set(record.items.map((i) => i.sku)).size;
  const headerEmoji =
    record.direction === 'REPLENISH_TO_MAIN' || record.direction === 'REPLENISH_KOLI_TO_WH2'
      ? '🔄'
      : record.direction === 'PULL_FROM_MAIN' || record.direction === 'PULL_WH2_TO_KOLI'
      ? '📦'
      : '🚚';
  const heading =
    record.direction === 'REPLENISH_TO_MAIN' || record.direction === 'REPLENISH_KOLI_TO_WH2'
      ? 'PICKING REPLENISH RAK UTAMA'
      : record.direction === 'PULL_FROM_MAIN' || record.direction === 'PULL_WH2_TO_KOLI'
      ? 'PICKING TARIK DARI RAK UTAMA'
      : 'PICKING RELOKASI & PENATAAN RAK';

  const lines: string[] = [
    `*${headerEmoji} ${heading}*`,
    `No. SJ   : \`${record.no_sj}\``,
    record.invoice_picking ? `Antrian  : \`${record.invoice_picking}\`` : '',
    areaOnly
      ? `Tujuan   : *${record.fromBuildingName} to ${record.toBuildingName}*`
      : `Rute     : *${record.fromBuildingName} ➔ ${record.toBuildingName}*`,
    `Tanggal  : ${new Date(record.createdAt).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })}`,
    `Pembuat  : ${formatOperatorWithPersonName(record.createdBy)}`,
    areaOnly
      ? `Total    : *${uniqueSkus} SKU / ${totalPcs} pcs* (${routes.length} rak asal)`
      : `Total    : *${uniqueSkus} SKU / ${totalPcs} pcs* (${routes.length} rute rak)`,
    ``,
    `📋 *DAFTAR BARANG:*`,
  ].filter((l) => l !== '');

  let num = 1;
  for (const r of routes) {
    lines.push(
      areaOnly
        ? `\n*RAK ASAL [${r.fromLokasi}] (${r.totalPcs} pcs)*`
        : `\n*RUTE [${r.fromLokasi}] ➔ [${r.toLokasi}] (${r.totalPcs} pcs)*`
    );
    for (const it of r.items) {
      const sz = it.size && it.size !== '-' ? it.size : 'ALL';
      lines.push(
        `${num++}. *${resolveProductName(it.sku, it.nama_produk)}*\n` +
          `   ├ Size   : *${sz}*\n` +
          `   ├ SKU    : \`${it.sku}\`\n` +
          `   ├ QTY    : *${it.qty} pcs*\n` +
          (areaOnly
            ? `   └ Rak Asal : *${r.fromLokasi}*`
            : `   └ Lokasi : *${r.fromLokasi}* ➔ *${r.toLokasi}*`)
      );
    }
  }

  if (record.invoice_picking) {
    lines.push(
      `\nScan WA setelah ambil: \`#OUT ${record.invoice_picking}\``,
      areaOnly
        ? `Setelah tiba di ${record.toBuildingName}, simpan ke rak tujuan via Putaway atau scan #IN + #LOK [Rak Tujuan].`
        : `Setelah taruh di rak tujuan, scan \`#IN <RAK TUJUAN>\`.`
    );
  }
  return lines.join('\n');
}

/**
 * Universal Shopee-Standard A4 Portrait Surat Jalan Picking for Inter-Warehouse
 * Replenish (WH 2 -> WH 1), Pull (WH 1 -> WH 2), and Rack Relocation tasks.
 * Uses LOCAL QRCode.toDataURL('#OUT [invoice_picking]') — zero external API.
 */
export async function printTransferPickingSuratJalanA4(
  record: TransferPickingMetaRecord
): Promise<void> {
  if (typeof document === 'undefined') return;
  const areaOnly = isAreaOnlyTransferDirection(record.direction);
  const routes = groupTransferItemsByRoute(record.items, areaOnly);
  const totalPcs = record.items.reduce((s, i) => s + (Number(i.qty) || 0), 0);
  const uniqueSkus = new Set(record.items.map((i) => i.sku)).size;
  const uniqueFrom = new Set(record.items.map((i) => i.fromLokasi)).size;
  const uniqueTo = new Set(record.items.map((i) => i.toLokasi).filter(Boolean)).size;

  const invCode = (record.invoice_picking || '').trim().toUpperCase();
  const qrPayload = invCode ? `#OUT ${invCode}` : `#OUT ${record.no_sj}`;
  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 150,
      margin: 1,
      errorCorrectionLevel: 'M',
    });
  } catch (err) {
    console.warn('[TransferPrint] Gagal membuat QR lokal:', err);
  }

  const docTitle =
    record.direction === 'REPLENISH_TO_MAIN' || record.direction === 'REPLENISH_KOLI_TO_WH2'
      ? 'SURAT JALAN PICKING — REPLENISH RAK UTAMA'
      : record.direction === 'PULL_FROM_MAIN' || record.direction === 'PULL_WH2_TO_KOLI'
      ? 'SURAT JALAN PICKING — TARIK DARI RAK UTAMA'
      : 'SURAT JALAN PICKING — RELOKASI & PENATAAN RAK';

  const dateStr = new Date(record.createdAt || Date.now()).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const creatorLabel = formatOperatorWithPersonName(record.createdBy);

  let rowNum = 1;
  const bodyRowsHtml = routes
    .map((r, rIdx) => {
      const routeHeader = areaOnly
        ? `
        <tr style="background:#f1f5f9;">
          <td colspan="7" style="padding:6px 8px;border:1px solid #000;font-size:10.5px;font-weight:900;">
            RAK ASAL #${rIdx + 1}: [ ${escapeHtml(r.fromLokasi)} ]
            &nbsp;&nbsp;&middot;&nbsp;&nbsp; ${r.items.length} SKU / ${r.totalPcs} pcs
          </td>
        </tr>`
        : `
        <tr style="background:#f1f5f9;">
          <td colspan="8" style="padding:6px 8px;border:1px solid #000;font-size:10.5px;font-weight:900;">
            RUTE #${rIdx + 1}: DARI [ ${escapeHtml(r.fromLokasi)} ] &nbsp;&rarr;&nbsp; KE [ ${escapeHtml(r.toLokasi)} ]
            &nbsp;&nbsp;&middot;&nbsp;&nbsp; ${r.items.length} SKU / ${r.totalPcs} pcs
          </td>
        </tr>`;
      const rows = r.items
        .map((it) => {
          const cleanName = resolveProductName(it.sku, it.nama_produk) || it.nama_produk || it.sku;
          const sz = it.size && it.size !== '-' ? it.size : 'ALL';
          return areaOnly
            ? `
            <tr>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-family:monospace;">${rowNum++}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-family:monospace;font-weight:900;background:#f8fafc;">${escapeHtml(r.fromLokasi)}</td>
              <td style="padding:5px 6px;border:1px solid #000;font-family:monospace;font-weight:700;">${escapeHtml(it.sku)}</td>
              <td style="padding:5px 6px;border:1px solid #000;font-weight:600;">${escapeHtml(cleanName)}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-weight:700;">${escapeHtml(sz)}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:right;font-family:monospace;font-weight:900;">${it.qty}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-size:9.5px;font-family:monospace;white-space:nowrap;">
                [ &nbsp; ] #OUT
              </td>
            </tr>`
            : `
            <tr>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-family:monospace;">${rowNum++}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-family:monospace;font-weight:900;background:#f8fafc;">${escapeHtml(r.fromLokasi)}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-family:monospace;font-weight:900;">${escapeHtml(r.toLokasi)}</td>
              <td style="padding:5px 6px;border:1px solid #000;font-family:monospace;font-weight:700;">${escapeHtml(it.sku)}</td>
              <td style="padding:5px 6px;border:1px solid #000;font-weight:600;">${escapeHtml(cleanName)}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-weight:700;">${escapeHtml(sz)}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:right;font-family:monospace;font-weight:900;">${it.qty}</td>
              <td style="padding:5px 6px;border:1px solid #000;text-align:center;font-size:9.5px;font-family:monospace;white-space:nowrap;">
                [ &nbsp; ] #OUT &nbsp; [ &nbsp; ] #IN
              </td>
            </tr>`;
        })
        .join('');
      return routeHeader + rows;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(record.no_sj)} - ${escapeHtml(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm 8mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; margin: 0; padding: 0; font-size: 10.5px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 10px; gap: 12px; }
    .brand { font-size: 16px; font-weight: 900; letter-spacing: 0.02em; }
    .doc-title { font-size: 12px; font-weight: 800; margin-top: 2px; }
    .route-line { font-size: 11px; margin-top: 5px; }
    .qr-box { border: 2px solid #000; padding: 5px; width: 128px; text-align: center; flex-shrink: 0; }
    .meta-grid { display: flex; gap: 10px; border: 1px solid #000; padding: 7px 10px; margin-bottom: 10px; background: #f8fafc; }
    .meta-col { flex: 1; }
    .meta-label { font-size: 8.5px; text-transform: uppercase; font-weight: 700; color: #333; }
    .meta-val { font-size: 11.5px; font-weight: 900; font-family: monospace; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    thead { display: table-header-group; }
    th { background: #000; color: #fff; padding: 6px 6px; border: 1px solid #000; font-size: 9.5px; text-transform: uppercase; text-align: left; }
    tr { page-break-inside: avoid; }
    .sop { border: 1px solid #000; border-left: 3px solid #000; padding: 7px 9px; font-size: 9.5px; line-height: 1.45; margin-bottom: 18px; }
    .sigs { display: flex; justify-content: space-between; margin-top: 24px; page-break-inside: avoid; }
    .sig { width: 30%; text-align: center; font-size: 10.5px; }
    .sig-line { margin-top: 48px; border-top: 1px solid #000; padding-top: 4px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="header">
    <div style="flex:1; min-width:0;">
      <div class="brand">WMS CHOCOCHIPS</div>
      <div class="doc-title">${escapeHtml(docTitle)}</div>
      <div class="route-line">
        ${
          areaOnly
            ? `<strong>Tujuan:</strong> ${escapeHtml(record.fromBuildingName)} to ${escapeHtml(record.toBuildingName)}`
            : `<strong>Rute Gedung:</strong> ${escapeHtml(record.fromBuildingName)} &rarr; ${escapeHtml(record.toBuildingName)}`
        }
      </div>
      <div style="margin-top:4px;font-family:monospace;font-size:10.5px;">
        <strong>NO. SJ:</strong> ${escapeHtml(record.no_sj)}
        ${invCode ? `&nbsp;&middot;&nbsp; <strong>INVOICE PICKING:</strong> ${escapeHtml(invCode)}` : ''}
      </div>
      <div style="margin-top:2px;font-size:9.5px;color:#333;">
        Dicetak: ${escapeHtml(dateStr)} &middot; Dibuat oleh: ${escapeHtml(creatorLabel)}
      </div>
    </div>
    <div class="qr-box">
      ${qrDataUrl ? `<img src="${qrDataUrl}" width="84" height="84" alt="${escapeHtml(qrPayload)}" style="display:block;margin:0 auto;" />` : ''}
      <div style="font-size:7.5px;font-weight:700;text-transform:uppercase;margin-top:2px;">Scan WA:</div>
      <div style="font-family:monospace;font-size:8px;font-weight:900;word-break:break-all;line-height:1.15;">${escapeHtml(qrPayload)}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div class="meta-col">
      <div class="meta-label">Total SKU / Baris</div>
      <div class="meta-val">${uniqueSkus} SKU (${record.items.length} baris)</div>
    </div>
    <div class="meta-col">
      <div class="meta-label">Total Qty Fisik</div>
      <div class="meta-val">${totalPcs} pcs</div>
    </div>
    <div class="meta-col">
      <div class="meta-label">${areaOnly ? 'Rak Asal & Tujuan' : 'Rute Rak'}</div>
      <div class="meta-val">${
        areaOnly
          ? `${uniqueFrom} Rak Asal &rarr; ${escapeHtml(record.toBuildingName)}`
          : `${uniqueFrom} Asal &rarr; ${uniqueTo} Tujuan`
      }</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:28px;text-align:center;">No</th>
        <th style="width:68px;text-align:center;">Rak Asal</th>
        ${areaOnly ? '' : '<th style="width:62px;text-align:center;">Rak Tujuan</th>'}
        <th style="width:118px;">Kode SKU</th>
        <th>Nama Produk</th>
        <th style="width:46px;text-align:center;">Size</th>
        <th style="width:46px;text-align:right;">Qty</th>
        <th style="width:${areaOnly ? '84px' : '108px'};text-align:center;">Ceklis Scan</th>
      </tr>
    </thead>
    <tbody>
      ${bodyRowsHtml}
      <tr style="background:#f1f5f9;font-weight:900;">
        <td colspan="${areaOnly ? 5 : 6}" style="padding:6px 8px;border:1px solid #000;text-align:right;text-transform:uppercase;font-size:10px;">Total Keseluruhan (${uniqueSkus} SKU)</td>
        <td style="padding:6px 6px;border:1px solid #000;text-align:right;font-family:monospace;">${totalPcs}</td>
        <td style="padding:6px 6px;border:1px solid #000;"></td>
      </tr>
    </tbody>
  </table>

  <div class="sop">
    <strong>Prosedur Kerja Picker:</strong>
    1. Ambil barang dari <strong>Rak Asal</strong> sesuai daftar, lalu scan QR <strong>${escapeHtml(qrPayload)}</strong> di aplikasi Tugas Picking atau WA agar tugas otomatis berstatus <strong>SELESAI</strong>.<br/>
    ${
      areaOnly
        ? `2. Bawa barang ke <strong>${escapeHtml(record.toBuildingName)}</strong>, lalu simpan ke rak tujuan yang tersedia (via <strong>Putaway</strong> atau scan <strong>#IN</strong> + <strong>#LOK [Rak Tujuan]</strong>).`
        : `2. Bawa ke <strong>Rak Tujuan</strong> (${escapeHtml(record.toBuildingName)}), rapikan barang, lalu scan <strong>#IN [Rak Tujuan]</strong> agar stok lokasi tercatat akurat.`
    }
    ${record.note ? `<br/><strong>Catatan:</strong> ${escapeHtml(record.note)}` : ''}
  </div>

  <div class="sigs">
    <div class="sig">
      <div>Ditugaskan Oleh</div>
      <div class="sig-line">${escapeHtml(creatorLabel)}</div>
    </div>
    <div class="sig">
      <div>Picker / Pengambil</div>
      <div class="sig-line">( .................................... )</div>
    </div>
    <div class="sig">
      <div>Penerima / Verifikasi</div>
      <div class="sig-line">( .................................... )</div>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 2500);
    }, 300);
  }
}
